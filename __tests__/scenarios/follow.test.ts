// What is followed over a contract's payments: its subcontracts, its schedule, its final account,
// the day's list and the reports.
import { sum } from "@handijitcom/decimal";
import { BAR_LISTS } from "@handijitcom/engine-project-and-records";
import type {
  BarFigure,
  SubCompareRow,
  Today,
  VarianceMonth,
} from "@handijitcom/engine-project-and-records";
import { CONSTRUCTION_SAMPLE } from "@handijitcom/engine-project-and-records/sqlite";
import { describe, expect, it } from "vitest";

import { four, openSite } from "../support/construction";
import type { Row, Site, Values } from "../support/construction";

const lira = (value: number): number => Math.round(value * 100);
const six = (value: number): number => Math.round(value * 1_000_000);

const lineOf = (site: Site, contract: Row, values: Values): Row =>
  site.add("contract.line", {
    contract: contract.id,
    group_name: "Bina",
    description: "Bina işleri",
    unit: "m³",
    ...values,
  });
const measured = (
  site: Site,
  contract: Row,
  line: Row,
  qty: number,
  measured_on: string
): Row => {
  const row = site.add("measurement.measurement", {
    contract: contract.id,
    line: line.id,
    measured_on,
    qty: four(qty),
  });
  site.call("measurement.review", { isApproved: true, ids: [row.id] });
  return row;
};
const pay = (site: Site, contract: Row, values: Values): Row => {
  return site.add("payment.payment", { contract: contract.id, ...values });
};
const approve = (site: Site, { id }: Row): void => {
  site.call("payment.approve", { id, isDeductionsConfirmed: true });
};
const today = (site: Site): Today => site.call("dashboard.today");
/** What waits, without the records' ids. */
const waiting = (site: Site) =>
  today(site).items.map(({ group, text, tone }) => [group, text, tone]);
const report = (site: Site, id: string, filters: Values = {}, more = {}) =>
  site
    .call<{ rows: { values: Values }[] }>("dashboard.report.page", {
      id,
      request: { filters, ...more },
    })
    .rows.map(({ values }) => values);

/** S07: 1.000 m³ of concrete at 100 TL, done by two subcontractors at 80 and 70. */
const openConcrete = () => {
  const site = openSite();
  site.call("shell.day.start");
  const main = site.contract({ amount: lira(200_000) });
  const line = lineOf(site, main, {
    code: "B.1",
    contract_qty: four(2_000),
    unit_price: four(100),
  });
  lineOf(site, main, {
    code: "B.2",
    contract_qty: four(10),
    unit_price: four(1),
  });
  // The firm and its work go by different names: the firm is what is shown.
  const sub = (name: string, price: number): readonly [Row, Row] => {
    const contract = site.contract({
      name: `${name} betonu`,
      role: "subcontract",
      parent: main.id,
      contractor: site.firm(name, "subcontractor").id,
      is_public: false,
    });
    return [
      contract,
      lineOf(site, contract, {
        code: "B.1",
        contract_qty: four(1_000),
        unit_price: four(price),
      }),
    ];
  };
  return { site, main, line, one: sub("Ay", 80), two: sub("Bey", 70) };
};

describe("the subcontracts beside their main contract (S07)", () => {
  it("marks the item they are past together, and stops nobody", () => {
    const { site, main, line, one, two } = openConcrete();
    measured(site, main, line, 1_000, "2026-06-10");
    measured(site, one[0], one[1], 600, "2026-06-10");
    measured(site, two[0], two[1], 500, "2026-06-12");
    const rows = site.call<SubCompareRow[]>("payment.subCompare", {
      contract: main.id,
    });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      code: "B.1",
      main_cum: four(1_000),
      main_amount: lira(100_000),
      sub_cum: four(1_100),
      sub_amount: lira(48_000 + 35_000),
      over: four(100),
      subs: [
        { name: "Ay", cum: four(600), amount: lira(48_000) },
        { name: "Bey", cum: four(500), amount: lira(35_000) },
      ],
    });
    // Until a day before the second one's.
    expect(
      site.call<SubCompareRow[]>("payment.subCompare", {
        contract: main.id,
        until: "2026-06-11",
      })[0]
    ).toMatchObject({ sub_cum: four(600), over: 0 });
    const payment = pay(site, two[0], { period_end: "2026-06-30" });
    const codes = () =>
      site
        .call<{ checks: { code: string }[] }>("payment.sheet", {
          id: payment.id,
        })
        .checks.map(({ code }) => code);
    expect(codes()).toContain("subOver");
    approve(site, payment);
    // Each is paid by its own.
    expect(site.get("payment.payment", payment.id)["e"]).toBe(lira(35_000));
    expect(codes()).toEqual([]);
    expect(
      report(site, "sub-comparison", { contract: main.id, is_over: true })
    ).toMatchObject([
      {
        code: "B.1",
        subs: "Ay, Bey",
        over: four(100),
        margin: lira(100_000 - 83_000),
      },
    ]);
  });

  it("is asked of a main contract, of what is paid by quantity", () => {
    const { site, main, one } = openConcrete();
    expect(site.refusal("payment.subCompare", { contract: one[0].id })).toBe(
      "INVALID"
    );
    const turnkey = site.contract({
      name: "Tesisat",
      role: "subcontract",
      kind: "lump_sum",
      parent: main.id,
      contractor: site.firm("Cem", "subcontractor").id,
      is_public: false,
    });
    lineOf(site, turnkey, { code: "B.2", weight: six(1) });
    expect(
      site
        .call<SubCompareRow[]>("payment.subCompare", { contract: main.id })
        .map(({ code, over }) => [code, over])
    ).toEqual([["B.1", 0]]);
    // A lump sum's own lines are shares.
    const whole = site.contract({ kind: "lump_sum" });
    lineOf(site, whole, { code: "1", weight: six(1) });
    const part = site.contract({
      name: "Parça",
      role: "subcontract",
      parent: whole.id,
      contractor: site.firm("Dal", "subcontractor").id,
      is_public: false,
    });
    lineOf(site, part, { code: "1", unit_price: four(5) });
    expect(site.call("payment.subCompare", { contract: whole.id })).toEqual([]);
  });
});

describe("the work beside the schedule", () => {
  it("adds up month by month, what was paid before the program among it", () => {
    const { site, main, line } = openConcrete();
    expect(
      site.call("payment.scheduleVariance", { contract: main.id })
    ).toEqual([]);
    site.call("contract.importPriorCumulatives", {
      contract: main.id,
      no: 2,
      periodEnd: "2026-09-30",
      a: lira(30_000),
      b: 0,
      advance: 0,
      lines: [{ line: line.id, done: four(300) }],
    });
    site.call("contract.saveSchedule", {
      contract: main.id,
      rows: [
        ["2026-10", 20_000],
        ["2026-12", 40_000],
        ["2027-01", 50_000],
      ].map(([month, amount]) => ({
        month,
        planned_amount: lira(amount as number),
      })),
    });
    measured(site, main, line, 100, "2026-10-05");
    measured(site, main, line, -20, "2026-12-01");
    const month = (
      name: string,
      planned: number,
      planned_total: number,
      actual: number | null,
      actual_total: number | null
    ): VarianceMonth => ({
      month: name,
      planned: lira(planned),
      planned_total: lira(planned_total),
      actual: actual === null ? null : lira(actual),
      actual_total: actual_total === null ? null : lira(actual_total),
      variance:
        actual_total === null ? null : lira(actual_total - planned_total),
    });
    expect(
      site.call("payment.scheduleVariance", { contract: main.id })
    ).toEqual([
      month("2026-09", 0, 0, 30_000, 30_000),
      month("2026-10", 20_000, 20_000, 10_000, 40_000),
      month("2026-11", 0, 20_000, 0, 40_000),
      month("2026-12", 40_000, 60_000, -2_000, 38_000),
      month("2027-01", 50_000, 110_000, null, null),
    ]);
    expect(
      report(site, "schedule-variance", { contract: main.id }).map(
        ({ name, behind, ahead }) => [name, behind, ahead]
      )
    ).toEqual([
      ["09.2026", null, lira(30_000)],
      ["10.2026", null, lira(20_000)],
      ["11.2026", null, lira(20_000)],
      ["12.2026", lira(22_000), null],
      ["01.2027", null, null],
    ]);
  });

  it("takes a lump sum's furthest percent", () => {
    const site = openSite();
    const contract = site.contract({ kind: "lump_sum" });
    const line = lineOf(site, contract, { code: "1", weight: six(1) });
    measured(site, contract, line, 10, "2026-10-05");
    measured(site, contract, line, 25, "2026-11-05");
    expect(
      site
        .call<VarianceMonth[]>("payment.scheduleVariance", {
          contract: contract.id,
        })
        .map(({ actual }) => actual)
    ).toEqual([lira(1_000_000), lira(1_500_000), 0].slice(0, 2));
    expect(
      report(site, "line-progress", { contract: contract.id })
    ).toMatchObject([
      { unit: "%", planned: four(100), done: four(25), share: 2_500 },
    ]);
  });
});

describe("the final account", () => {
  it("sets every line of the contract beside what was made of it", () => {
    const { site, main, line } = openConcrete();
    measured(site, main, line, 2_100, "2026-06-10");
    const interim = pay(site, main, { period_end: "2026-06-30" });
    const render = (record: string) =>
      site.problem("outputs.render", { output: "final-account", record });
    expect(render(interim.id)?.code).toBe("WRONG_STATUS");
    approve(site, interim);
    const last = pay(site, main, { period_end: "2026-07-31", kind: "final" });
    const { html } = site.call<{ html: string }>("outputs.render", {
      output: "final-account",
      record: last.id,
    });
    expect(html).toContain("KESİN HESAP CETVELİ");
    // Made 210.000, in the contract 200.000 and the ten nobody made.
    for (const text of ["210.000,00", "200.010,00", "9.990,00"])
      expect(html).toContain(text);
    const { tables } = site.call<{ tables: { rows: unknown[][] }[] }>(
      "outputs.excel",
      { output: "final-account", record: last.id }
    );
    expect(tables[0]?.rows).toEqual([
      [
        "Bina",
        "B.1",
        "Bina işleri",
        "m³",
        2_000,
        2_100,
        100,
        100,
        200_000,
        210_000,
        10_000,
      ],
      ["Bina", "B.2", "Bina işleri", "m³", 10, 0, -10, 1, 10, 0, -10],
    ]);
    approve(site, last);
    // What is printed again is what was approved.
    site.change("contract.contract", main, { contract_no: "2026/99" });
    expect(
      site.call<{ html: string }>("outputs.render", {
        output: "final-account",
        record: last.id,
      }).html
    ).not.toContain("2026/99");
  });

  it("says a lump sum by its percents", () => {
    const site = openSite();
    const contract = site.contract({ kind: "lump_sum" });
    const line = lineOf(site, contract, { code: "1", weight: six(1) });
    measured(site, contract, line, 100, "2026-10-05");
    const last = pay(site, contract, {
      period_end: "2026-10-31",
      kind: "final",
    });
    const { tables } = site.call<{ tables: { rows: unknown[][] }[] }>(
      "outputs.excel",
      { output: "final-account", record: last.id }
    );
    expect(tables[0]?.rows[0]?.slice(3, 8)).toEqual(["%", 100, 100, 0, null]);
  });
});

describe("Bugün", () => {
  it("tells what waits until it is done", () => {
    const { site, main, line } = openConcrete();
    expect(today(site)).toEqual({
      day: "2026-12-23",
      figures: {
        due: 0,
        review: 0,
        returned: 0,
        approval: 0,
        unreceived: 0,
      },
      items: [],
    });
    const entry = site.add("measurement.measurement", {
      contract: main.id,
      line: line.id,
      measured_on: "2026-11-30",
      qty: four(5),
    });
    const DUE = ["due", "1. hakedişin dönemi geldi", "warning"];
    // Work of a month that is over, though it is not approved yet.
    expect(waiting(site)).toEqual([DUE, ["review", "Onay bekliyor", "info"]]);
    site.call("measurement.submit", { id: entry.id });
    expect(waiting(site)).toEqual([DUE, ["review", "Onay bekliyor", "info"]]);
    site.clock.now += 4 * 86_400_000;
    expect(waiting(site)).toEqual([
      ["review", "4 gündür onay bekliyor", "danger"],
      DUE,
    ]);
    site.call("measurement.review", {
      isApproved: false,
      ids: [entry.id],
      note: "Aks yanlış",
    });
    expect(waiting(site)[0]).toEqual(["returned", "Aks yanlış", "danger"]);
    expect(today(site).figures).toMatchObject({ returned: 1, review: 0 });
  });

  it("goes with a payment from its period to its objection", () => {
    const { site, main, line } = openConcrete();
    measured(site, main, line, 5, "2026-11-30");
    const payment = site.add("payment.payment", {
      contract: main.id,
      period_end: "2026-11-30",
    });
    expect(waiting(site)).toEqual([
      ["approval", "1. hakediş onay bekliyor", "warning"],
    ]);
    expect(today(site).figures.approval).toBe(1);
    approve(site, payment);
    expect(waiting(site)).toEqual([
      ["unreceived", "1. hakedişin parası gelmedi", "info"],
    ]);
    expect(today(site).items).toMatchObject([{ amount: lira(600) }]);
    site.add("payment.receipt", { payment: payment.id, amount: lira(600) });
    expect(waiting(site)).toEqual([]);
    const objection = site.add("payment.objection", {
      payment: payment.id,
      petition_on: "2026-12-20",
      subject: "Miktar",
      reason: "Eksik ölçüldü",
    });
    expect(waiting(site)).toEqual([
      ["objection", "1. hakedişe itiraz 3 gündür sonuç bekliyor", "info"],
    ]);
    site.change("payment.objection", objection, {
      closed_on: "2026-12-22",
      result: "Kabul",
    });
    expect(waiting(site)).toEqual([]);
  });

  it("tells a payment that lacks something apart from one that waits for its approval", () => {
    const { site, main, line } = openConcrete();
    measured(site, main, line, 5, "2026-11-10");
    measured(site, main, line, -2, "2026-10-10");
    const payment = site.add("payment.payment", {
      contract: main.id,
      period_end: "2026-10-31",
    });
    expect(waiting(site)).toEqual([
      ["draft", "1. hakediş tamamlanmayı bekliyor", "info"],
    ]);
    expect(today(site).figures.approval).toBe(1);
    // Until a day that has both nothing is lacking.
    site.change("payment.payment", payment, { period_end: "2026-11-30" });
    expect(waiting(site)).toEqual([
      ["approval", "1. hakediş onay bekliyor", "warning"],
    ]);
  });

  it("counts a month over on its own last day, and a job past its time", () => {
    const { site, main, line } = openConcrete();
    measured(site, main, line, 5, "2026-12-15");
    expect(waiting(site)).toEqual([]);
    site.clock.now = Date.parse("2026-12-31T09:00:00Z");
    expect(waiting(site)).toEqual([
      ["due", "1. hakedişin dönemi geldi", "warning"],
    ]);
    site.clock.now = Date.parse("2027-03-02T09:00:00Z");
    expect(waiting(site)[0]).toEqual([
      "late",
      "İşin süresi 2 gün önce doldu",
      "danger",
    ]);
  });
});

describe("the reports", { timeout: 60_000 }, () => {
  it("open with the sample's own, each with its rows", () => {
    const site = openSite({ sector: { sample: CONSTRUCTION_SAMPLE } });
    // An empty file has nothing to choose; every report still opens.
    const ids = site
      .call<{ reports: { id: string }[] }[]>("dashboard.report.list")
      .flatMap(({ reports }) => reports.map(({ id }) => id));
    expect(ids).toHaveLength(9);
    for (const id of ids) site.call("dashboard.report.get", { id });
    site.call("sample.load");
    const first = (id: string, key: string): string => {
      const { definition } = site.call<{
        definition: { filters: { key: string; default?: string }[] };
      }>("dashboard.report.get", { id });
      return definition.filters.find((filter) => filter.key === key)
        ?.default as string;
    };
    const main = first("payment-summary", "contract");
    const [contract] = site.list("contract.contract", {
      filters: { role: ["main"] },
    }).rows;
    expect(main).toBe(contract?.id);
    const of = { contract: main };
    const payments = report(site, "payment-summary", of);
    // The fourth one waits for its approval: it is not in the report yet.
    expect(payments.map(({ name }) => name)).toEqual(["1", "2", "3"]);
    const sum = (rows: readonly Values[], key: string): number =>
      rows.reduce((total, row) => total + (row[key] as number), 0);
    const approved = payments;
    const [totals] = report(site, "contract-totals", {
      role: "Ana sözleşme",
    });
    expect(totals).toMatchObject({
      done: approved.at(-1)?.["a"],
      escalation: sum(approved, "escalation"),
      g: sum(approved, "g"),
      h: sum(approved, "h"),
      payable: sum(approved, "payable"),
    });
    expect(sum(report(site, "deductions", of), "amount")).toBe(
      sum(approved, "h")
    );
    expect(
      report(site, "deductions", of, { grouping: "label" }).length
    ).toBeLessThan(report(site, "deductions", of).length);
    // Everything approved until today is in the lines, paid or not.
    const [last] = site.list("payment.payment", {
      filters: { contract: [main] },
    }).rows;
    expect(sum(report(site, "line-progress", of), "done_amount")).toBe(
      last?.["a"]
    );
    expect(
      report(site, "schedule-variance", of).findLast(
        (row) => row["actual_total"] !== null
      )?.["actual_total"]
    ).toBe(last?.["a"]);
    expect(report(site, "sub-comparison", of).map(({ over }) => over)).toEqual([
      0, 0, 0,
    ]);
    expect(report(site, "waiting-measurements")).toHaveLength(6);
    const changed = report(site, "revision-difference", {
      revision: first("revision-difference", "revision"),
      is_changed: true,
    });
    expect(changed).toMatchObject([
      { code: "ÖR.11.003", qty_difference: four(212), before_qty: 0 },
    ]);
    expect(
      report(site, "estimate-materials", {
        estimate: first("estimate-materials", "estimate"),
      })
    ).toMatchObject([
      // 24,5 m² of the ramp's covering, 1,05 of tiles each.
      { code: "ÖR.M.05", kind: "Malzeme", qty: four(25.725) },
      { code: "ÖR.M.06", kind: "Malzeme", qty: four(147) },
      { code: "ÖR.İ.01", kind: "İşçilik" },
      { code: "ÖR.İ.02", kind: "İşçilik" },
    ]);
    expect(waiting(site).map(([group]) => group)).toEqual([
      "returned",
      "approval",
      "due",
      "due",
      "review",
      "review",
      "review",
      "review",
      "review",
      "unreceived",
      "unpaid",
    ]);
  });

  it("have a line without a quantity, and what a revision took out or repriced", () => {
    const site = openSite();
    const contract = site.contract();
    lineOf(site, contract, { code: "Z.1", unit_price: four(10) });
    expect(
      report(site, "line-progress", { contract: contract.id })
    ).toMatchObject([{ planned: 0, share: null }]);

    const list = site.priceList();
    site.item(list, "A.1", 100);
    site.item(list, "A.2", 50);
    const estimate = site.add("estimate.estimate", {
      name: "Depo",
      price_list: list.id,
    });
    for (const code of ["A.1", "A.2"])
      site.add("estimate.line", {
        estimate: estimate.id,
        group_name: "Bina",
        code,
        qty: four(3),
      });
    const { id: revision } = site.call<{ id: string }>("estimate.revise", {
      estimate: estimate.id,
    });
    const [, second] = site.call<{ lines: Row[] }>("estimate.sheet", {
      estimate: revision,
    }).lines;
    site.remove("estimate.line", second as Row);
    expect(
      report(site, "revision-difference", { revision }).map((row) => [
        row["code"],
        row["after_qty"],
        row["is_changed"],
      ])
    ).toEqual([
      ["A.1", four(3), 0],
      ["A.2", 0, 1],
    ]);
    // The same quantity at another price.
    const dearer = site.priceList({ year: 2027 });
    site.item(dearer, "A.1", 120);
    const { id: repriced } = site.call<{ id: string }>("estimate.reprice", {
      estimate: revision,
      priceList: dearer.id,
    });
    expect(
      report(site, "revision-difference", { revision: repriced })
    ).toMatchObject([
      { code: "A.1", qty_difference: 0, amount_difference: lira(60) },
    ]);
  });
});

it("says on the bottom bar as many as the list it opens has, what is years old among them", () => {
  const site = openSite();
  site.call("shell.day.start");
  const bar = () => site.call<Record<BarFigure, number>>("dashboard.bar");
  expect(bar()).toEqual({
    running: 0,
    waiting: 0,
    total: 0,
    received: 0,
    left: 0,
    subPaid: 0,
    subLeft: 0,
  });
  const old = site.contract({ name: "Eski iş", signed_on: "2023-05-02" });
  site.contract({ name: "Yeni iş" });
  const line = lineOf(site, old, {
    code: "B.1",
    contract_qty: four(10),
    unit_price: four(100),
  });
  measured(site, old, line, 4, "2026-06-20");
  const paid = pay(site, old, { period_end: "2026-06-30" });
  expect(bar()).toMatchObject({ running: 2, waiting: 1, total: 0 });
  approve(site, paid);
  expect(bar()).toMatchObject({ running: 2, waiting: 0 });
  expect(bar().total).toBeGreaterThan(0);
  expect(bar().left).toBe(bar().total);
  measured(site, old, line, 6, "2026-07-20");
  pay(site, old, { period_end: "2026-07-31" });
  for (const [figure, { filters, record, ...by }] of Object.entries(
    BAR_LISTS
  )) {
    const { rows, total } = site.list(record.channel as string, { filters });
    expect(bar()[figure as BarFigure], figure).toBe(
      "sum" in by ? sum(rows.map((row) => row[by.sum] as number)) : total
    );
  }
});
