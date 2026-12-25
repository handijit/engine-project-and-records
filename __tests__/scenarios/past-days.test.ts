// A day that is past is read as it stood: what was paid and measured after it is not in it, on the
// screen, in Excel and on paper.
import type {
  LedgerLine,
  PaymentSheet,
  SubCompareRow,
} from "@handijitcom/engine-project-and-records";
import { describe, expect, it } from "vitest";

import { four, openSite } from "../support/construction";
import type { Row, Site, Values } from "../support/construction";

const lira = (value: number): number => Math.round(value * 100);

const lineOf = (site: Site, contract: Row, values: Values): Row =>
  site.add("contract.line", {
    contract: contract.id,
    group_name: "Duvar işleri",
    description: "Tuğla duvar",
    unit: "m²",
    ...values,
  });
const measured = (
  site: Site,
  contract: Row,
  line: Row,
  qty: number,
  measured_on: string,
  more: Values = {}
): Row => {
  const row = site.add("measurement.measurement", {
    contract: contract.id,
    line: line.id,
    measured_on,
    qty: four(qty),
    ...more,
  });
  site.call("measurement.review", { isApproved: true, ids: [row.id] });
  return row;
};
const pay = (site: Site, contract: Row, period_end: string): Row => {
  const payment = site.add("payment.payment", {
    contract: contract.id,
    period_end,
  });
  site.call("payment.approve", {
    id: payment.id,
    isDeductionsConfirmed: true,
  });
  return payment;
};
const ledger = (site: Site, { id }: Row, until: string): LedgerLine =>
  site.call<LedgerLine[]>("ledger.build", {
    contract: id,
    until,
  })[0] as LedgerLine;
/** Before, in the period and altogether, in whole units. */
const made = (site: Site, contract: Row, until: string): readonly number[] => {
  const { cum, period, prev } = ledger(site, contract, until);
  return [prev, period, cum].map((qty) => qty / 10_000);
};
const report = (site: Site, id: string, filters: Values): Values[] =>
  site
    .call<{ rows: { values: Values }[] }>("dashboard.report.page", {
      id,
      request: { filters },
    })
    .rows.map(({ values }) => values);

/** A wall with 120 m² paid before the program, three payments after it and work in none yet. */
const openPaidWall = () => {
  const site = openSite();
  site.call("shell.day.start");
  const contract = site.contract();
  const line = lineOf(site, contract, {
    code: "D.1",
    contract_qty: four(500),
    unit_price: four(800),
  });
  site.call("contract.importPriorCumulatives", {
    contract: contract.id,
    no: 3,
    periodEnd: "2026-05-31",
    a: lira(96_000),
    b: 0,
    advance: 0,
    lines: [{ line: line.id, done: four(120) }],
  });
  for (const [qty, day, end] of [
    [30, "2026-06-20", "2026-06-30"],
    [40, "2026-07-10", "2026-07-31"],
    [25, "2026-08-20", "2026-08-31"],
  ] as const) {
    measured(site, contract, line, qty, day);
    pay(site, contract, end);
  }
  measured(site, contract, line, 10, "2026-09-10");
  return { site, contract, line };
};

describe("the green ledger of a past day", () => {
  it("goes on from the last payment whose period was over by then", () => {
    const { site, contract } = openPaidWall();
    const until = (day: string) => made(site, contract, day);
    // The opening stands from the end of its own period on.
    expect(until("2026-05-30")).toEqual([0, 0, 0]);
    expect(until("2026-05-31")).toEqual([120, 0, 120]);
    expect(until("2026-06-19")).toEqual([120, 0, 120]);
    expect(until("2026-06-29")).toEqual([120, 30, 150]);
    expect(until("2026-06-30")).toEqual([150, 0, 150]);
    expect(until("2026-07-15")).toEqual([150, 40, 190]);
    expect(until("2026-07-31")).toEqual([190, 0, 190]);
    expect(until("2026-08-20")).toEqual([190, 25, 215]);
    expect(until("2026-12-23")).toEqual([215, 10, 225]);
    // The measurements under the line stand in the same column as their figure.
    expect(
      ledger(site, contract, "2026-07-15").measurements.map(
        ({ is_paid, part }) => [is_paid, part / 10_000]
      )
    ).toEqual([
      [true, 30],
      [false, 40],
    ]);
  });

  it("is the same on paper and in Excel", () => {
    const { site, contract } = openPaidWall();
    const { outputs } = site.engine();
    const item = {
      output: "green-book",
      record: contract.id,
      params: { until: "2026-07-15" },
    };
    expect(outputs.excel(item).tables[0]?.rows).toEqual([
      ["Duvar işleri", "D.1", "Tuğla duvar", "m²", 500, 150, 40, 190],
    ]);
    const { html } = outputs.render(item);
    expect(html).toContain("190");
    expect(html).not.toContain("215");
    expect(html).not.toContain("ATŞ-000003");
  });

  it("has a lump sum's percent of that day", () => {
    const site = openSite();
    site.call("shell.day.start");
    const contract = site.contract({ kind: "lump_sum" });
    const line = lineOf(site, contract, { code: "1", weight: 1_000_000 });
    for (const [percent, day, end] of [
      [20, "2026-06-20", "2026-06-30"],
      [50, "2026-07-10", "2026-07-31"],
      [80, "2026-08-20", "2026-08-31"],
    ] as const) {
      measured(site, contract, line, percent, day);
      pay(site, contract, end);
    }
    expect(made(site, contract, "2026-07-15")).toEqual([20, 30, 50]);
    expect(
      ledger(site, contract, "2026-07-15").measurements.map(
        ({ part }) => part / 10_000
      )
    ).toEqual([20, 30]);
    expect(made(site, contract, "2026-07-31")).toEqual([50, 0, 50]);
    expect(made(site, contract, "2026-06-01")).toEqual([0, 0, 0]);
  });

  it("has a payment approved before its period is over from its approval on", () => {
    const site = openSite();
    site.call("shell.day.start");
    const contract = site.contract();
    const line = lineOf(site, contract, {
      code: "D.1",
      contract_qty: four(500),
      unit_price: four(800),
    });
    measured(site, contract, line, 30, "2026-12-20");
    pay(site, contract, "2026-12-31");
    // Approved on the 23rd: that day it is behind, the day before it was not.
    expect(made(site, contract, "2026-12-22")).toEqual([0, 30, 30]);
    expect(made(site, contract, "2026-12-23")).toEqual([30, 0, 30]);
  });
});

/** A wall given to a subcontractor: the main contract is paid until August, the subcontract is not. */
const openGivenWall = () => {
  const site = openSite();
  site.call("shell.day.start");
  const main = site.contract();
  const wall = lineOf(site, main, {
    code: "D.1",
    contract_qty: four(500),
    unit_price: four(800),
  });
  const sub = site.contract({
    name: "Duvar taşeronu",
    role: "subcontract",
    parent: main.id,
    contractor: site.firm("Usta Duvar", "subcontractor").id,
    is_public: false,
  });
  const own = lineOf(site, sub, {
    code: "D.1",
    contract_qty: four(500),
    unit_price: four(600),
  });
  measured(site, main, wall, 60, "2026-06-10", { subcontract: sub.id });
  // The subcontractor writes 15 m² the main contract does not have.
  measured(site, sub, own, 15, "2026-06-12");
  pay(site, main, "2026-06-30");
  measured(site, main, wall, 40, "2026-07-10");
  pay(site, main, "2026-07-31");
  return { site, main, wall, sub };
};

describe("a subcontract beside its main contract on a past day", () => {
  it("is set beside what the main contract had come to by then", () => {
    const { site, main, sub } = openGivenWall();
    const compare = (until: string) =>
      site.call<SubCompareRow[]>("payment.subCompare", {
        contract: main.id,
        until,
      })[0];
    expect(compare("2026-06-30")).toMatchObject({
      main_cum: four(60),
      main_amount: lira(48_000),
      sub_cum: four(75),
      over: four(15),
    });
    expect(compare("2026-07-31")).toMatchObject({
      main_cum: four(100),
      over: 0,
    });
    // Its payment of June says so, though the main contract went on since.
    const payment = site.add("payment.payment", {
      contract: sub.id,
      period_end: "2026-06-30",
    });
    expect(
      site
        .call<PaymentSheet>("payment.sheet", { id: payment.id })
        .checks.map(({ code }) => code)
    ).toContain("subOver");
    // Paid later on both sides, that day stays as it was.
    site.call("payment.approve", {
      id: payment.id,
      isDeductionsConfirmed: true,
    });
    expect(compare("2026-06-30")).toMatchObject({
      main_cum: four(60),
      sub_cum: four(75),
    });
    expect(made(site, sub, "2026-06-11")).toEqual([0, 60, 60]);
  });
});

describe("the reports of a period that is past", () => {
  it("say the same after the payments that follow", () => {
    const { site, contract, line } = openPaidWall();
    const period = { from: "2026-06-01", to: "2026-07-31" };
    const read = () => ({
      payments: report(site, "payment-summary", {
        contract: contract.id,
        period,
      }),
      deductions: report(site, "deductions", {
        contract: contract.id,
        period,
      }),
      // May to August.
      months: report(site, "schedule-variance", {
        contract: contract.id,
      }).slice(0, 4),
    });
    const before = read();
    expect(before.payments.map(({ a }) => a)).toEqual([
      lira(120_000),
      lira(152_000),
    ]);
    expect(before.months.map(({ actual_total }) => actual_total)).toEqual([
      lira(96_000),
      lira(120_000),
      lira(152_000),
      lira(172_000),
    ]);
    pay(site, contract, "2026-09-30");
    measured(site, contract, line, 5, "2026-10-10");
    pay(site, contract, "2026-10-31");
    expect(read()).toEqual(before);
  });
});
