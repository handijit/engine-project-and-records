import {
  EXTRA_KINDS,
  reservationText,
} from "@handijitcom/engine-project-and-records";
import type { PaymentSheet } from "@handijitcom/engine-project-and-records";
import { describe, expect, it } from "vitest";

import { four, openSite } from "../support/construction";
import type { Row, Site, Values } from "../support/construction";

const PAYMENT = "payment.payment";
const OBJECTION = "payment.objection";
/** Lira as kuruş. */
const lira = (value: number): number => Math.round(value * 100);
const six = (value: number): number => Math.round(value * 1_000_000);

const lineOf = (site: Site, contract: Row, values: Values): Row =>
  site.add("contract.line", {
    contract: contract.id,
    group_name: "Bina",
    description: "Bina işleri",
    ...values,
  });
const measured = (
  site: Site,
  contract: Row,
  line: Row,
  qty: number,
  measured_on = "2026-06-20",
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
const withRates = (site: Site, { id }: Row, template = "public_2025"): void => {
  site.call("contract.applyDeductionTemplate", { contract: id, template });
};
const index = (site: Site, month: string, value: number, name = "Endeks") =>
  site.add("pricebook.index-value", {
    index_name: name,
    month,
    value: six(value),
  });
const pay = (
  site: Site,
  { id }: Row,
  period_end = "2026-06-30",
  more: Values = {}
): Row => site.add(PAYMENT, { contract: id, period_end, ...more });
const calculate = (site: Site, { id }: Row, more: Values = {}) =>
  site.problem("payment.calculate", { id, ...more });
const sheet = (site: Site, { id }: Row): PaymentSheet =>
  site.call("payment.sheet", { id });
const amounts = ({ deductions }: PaymentSheet) =>
  Object.fromEntries(deductions.map(({ amount, kind }) => [kind, amount]));
const codes = ({ checks }: PaymentSheet) => checks.map(({ code }) => code);

/** S01's school: a turnkey job of 10.000.000 with a fifth of it paid before the program. */
const openTurnkey = ({
  opening = {},
  ...more
}: Values & { readonly opening?: Values } = {}) => {
  const site = openSite();
  site.call("shell.day.start");
  const contract = site.contract({
    kind: "lump_sum",
    advance_amount: lira(1_000_000),
    advance_recovery_rate: 1_500,
    price_escalation: true,
    base_index_month: "02.2026",
    ...more,
  });
  const line = lineOf(site, contract, { code: "1", weight: six(1) });
  withRates(site, contract);
  site.call("contract.saveCoefficients", {
    contract: contract.id,
    rows: [{ symbol: "a", index_name: "Endeks", coef: six(1) }],
  });
  site.call("contract.importPriorCumulatives", {
    contract: contract.id,
    no: 3,
    periodEnd: "2026-05-31",
    a: lira(2_000_000),
    b: lira(50_000),
    advance: 0,
    lines: [{ line: line.id, done: four(20) }],
    ...opening,
  });
  index(site, "02.2026", 1_000);
  return { site, contract, line };
};
/** A unit price job: a wall of 1.000 m² at 800 TL, no escalation. */
const openWall = (more: Values = {}) => {
  const site = openSite();
  site.call("shell.day.start");
  const contract = site.contract({ amount: lira(800_000), ...more });
  const line = lineOf(site, contract, {
    code: "D.1",
    unit: "m²",
    contract_qty: four(1_000),
    unit_price: four(800),
  });
  withRates(site, contract);
  return { site, contract, line };
};

describe("a correction dated before what it corrects", () => {
  it("stops the payment that would come to a minus, in plain words", () => {
    const { site, contract, line } = openWall();
    measured(site, contract, line, 50, "2026-07-10");
    measured(site, contract, line, -20, "2026-06-10");
    const payment = pay(site, contract);
    expect(sheet(site, payment)).toMatchObject({
      payment: { status: "draft" },
      checks: [
        { code: "minusLines" },
        { code: "payable" },
        { code: "deductions" },
      ],
    });
    expect(site.problem("payment.approve", { id: payment.id })).toMatchObject({
      code: "BLOCKED",
      message: expect.stringContaining("D.1") as string,
      details: { reason: "minusLines" },
    });
    // Until a day that has both it is what is left.
    const later = site.change(PAYMENT, payment, { period_end: "2026-07-31" });
    expect(later["status"]).toBe("calculated");
    expect(sheet(site, later).totals.a).toBe(lira(24_000));
  });
});

describe("an interim payment", () => {
  it("comes to what the standard contract says (S01)", () => {
    const { site, contract, line } = openTurnkey();
    index(site, "06.2026", 1_080);
    measured(site, contract, line, 35);
    const payment = pay(site, contract);
    expect(payment).toMatchObject({
      no: 4,
      period_start: "2026-06-01",
      status: "calculated",
      // It opens worked out.
      payable: lira(1_409_027.74),
    });
    const { escalation, totals, ...rest } = sheet(site, payment);
    expect(totals).toEqual({
      a: lira(3_500_000),
      b: lira(141_800),
      c: lira(3_641_800),
      d: lira(2_050_000),
      e: lira(1_591_800),
      f: lira(318_360),
      g: lira(1_910_160),
      h: lira(501_132.26),
      payable: lira(1_409_027.74),
    });
    expect(escalation).toEqual([
      {
        work_month: "2026-06",
        index_month: "2026-06",
        work_amount: lira(1_500_000),
        measured_amount: lira(1_500_000),
        advance_amount: lira(225_000),
        b: six(0.9),
        pn: six(1.08),
        amount: lira(91_800),
        status: "calculated",
        settles_id: null,
      },
    ]);
    expect(amounts({ escalation, totals, ...rest })).toEqual({
      stamp_tax: lira(15_090.26),
      income_tax: lira(79_590),
      vat_withholding: lira(127_344),
      acceptance: lira(48_600),
      escalation_bond: lira(5_508),
      addition_bond: 0,
      advance_offset: lira(225_000),
    });
    expect(rest.lines).toMatchObject([
      {
        prev: four(20),
        period: four(15),
        cum: four(35),
        prev_amount: lira(2_000_000),
        cum_amount: lira(3_500_000),
        is_shared: true,
      },
    ]);
  });

  it("does not take the advance out of a fall in prices", () => {
    const { site, contract, line } = openTurnkey();
    index(site, "06.2026", 950);
    measured(site, contract, line, 35);
    const payment = pay(site, contract);
    const worked = sheet(site, payment);
    // 1.500.000 × 0,90 × (−0,05); E = 3.482.500 − 2.050.000
    expect(worked.totals).toEqual({
      a: lira(3_500_000),
      b: lira(-17_500),
      c: lira(3_482_500),
      d: lira(2_050_000),
      e: lira(1_432_500),
      f: lira(286_500),
      g: lira(1_719_000),
      h: lira(467_555.1),
      payable: lira(1_251_444.9),
    });
    expect(amounts(worked)).toMatchObject({
      acceptance: lira(42_750),
      escalation_bond: 0,
      advance_offset: lira(225_000),
    });
  });

  it("takes back no more of the advance than is left (S03)", () => {
    const { site, contract, line } = openTurnkey({
      opening: { advance: lira(980_000) },
    });
    index(site, "06.2026", 1_000);
    measured(site, contract, line, 35);
    const payment = pay(site, contract);
    expect(amounts(sheet(site, payment)).advance_offset).toBe(lira(20_000));
    // The advance cannot fall under what was taken back.
    expect(
      site.changeProblem("contract.contract", contract, {
        advance_amount: lira(900_000),
      })?.fields[0]?.field
    ).toBe("advance_amount");
  });

  it("takes all of it back in the last one", () => {
    const { site, contract, line } = openTurnkey();
    index(site, "06.2026", 1_100);
    measured(site, contract, line, 25);
    const payment = pay(site, contract, "2026-06-30", {
      is_last_interim: true,
    });
    const worked = sheet(site, payment);
    expect(amounts(worked).advance_offset).toBe(lira(1_000_000));
    // 500.000 of work, all of it paid by the advance: nothing is left to escalate.
    expect(worked.totals.b).toBe(lira(50_000));
    expect(codes(worked)).toContain("payable");
  });

  it("spreads a period over its months (An of each, the advance by them)", () => {
    const { site, contract, line } = openTurnkey();
    index(site, "06.2026", 1_080);
    index(site, "07.2026", 1_100);
    measured(site, contract, line, 30, "2026-06-20");
    measured(site, contract, line, 35, "2026-07-20");
    const payment = pay(site, contract, "2026-07-31");
    // 850.000 × 0,90 × 0,08 + 425.000 × 0,90 × 0,10
    expect(sheet(site, payment)).toMatchObject({
      totals: { b: lira(50_000 + 61_200 + 38_250) },
      escalation: [
        { work_amount: lira(1_000_000), advance_amount: lira(150_000) },
        { work_amount: lira(500_000), advance_amount: lira(75_000) },
      ],
    });
    const month = (name: string, work: number | null) => ({
      month: name,
      index_month: name,
      work,
      is_deferred: false,
    });
    expect(
      calculate(site, payment, {
        months: [month("2026-06", lira(1)), month("2026-07", lira(2))],
      })?.fields[0]?.field
    ).toBe("months");
    // The user knows better which month it was made in.
    calculate(site, payment, {
      months: [
        month("2026-06", lira(500_000)),
        { ...month("2026-07", lira(1_000_000)), index_month: "2026-06" },
      ],
    });
    expect(sheet(site, payment)).toMatchObject({
      totals: { b: lira(141_800) },
      escalation: [
        { work_amount: lira(500_000) },
        { work_amount: lira(1_000_000), index_month: "2026-06" },
      ],
    });
  });

  it("follows a measurement into another month though the total stays", () => {
    const { site, contract, line } = openTurnkey();
    index(site, "06.2026", 1_080);
    index(site, "07.2026", 1_100);
    measured(site, contract, line, 30, "2026-06-20");
    const moving = measured(site, contract, line, 35, "2026-07-20");
    const payment = pay(site, contract, "2026-07-31");
    const works = () =>
      sheet(site, payment).escalation.map(({ work_amount }) => work_amount);
    const review = (isApproved: boolean) =>
      site.call("measurement.review", {
        ids: [moving.id],
        isApproved,
        ...(isApproved ? {} : { note: "Tarihi yanlış" }),
      });
    const dated = (measured_on: string): void => {
      review(false);
      site.change("measurement.measurement", moving, { measured_on });
      review(true);
    };
    const refreshed = () => {
      expect(sheet(site, payment).is_stale).toBe(true);
      site.call("payment.refresh", { id: payment.id });
      expect(sheet(site, payment).is_stale).toBe(false);
      return works();
    };
    dated("2026-06-25");
    expect(refreshed()).toEqual([lira(1_500_000), 0]);

    // A split written by hand stands, whatever else is said, until a measurement moves again.
    calculate(site, payment, {
      months: [
        { month: "2026-06", work: lira(500_000) },
        { month: "2026-07", work: lira(1_000_000) },
      ],
    });
    calculate(site, payment, {
      months: [{ month: "2026-07", index_month: "2026-06" }],
    });
    expect(works()).toEqual([lira(500_000), lira(1_000_000)]);
    dated("2026-07-20");
    expect(refreshed()).toEqual([lira(1_000_000), lira(500_000)]);
    expect(sheet(site, payment).escalation[1]).toMatchObject({
      index_month: "2026-06",
    });

    // What is approved stays as it is.
    site.call("payment.approve", {
      id: payment.id,
      isDeductionsConfirmed: true,
    });
    const printed = sheet(site, payment);
    expect(
      site.changeProblem("measurement.measurement", moving, {
        measured_on: "2026-06-25",
      })
    ).toBeDefined();
    expect(sheet(site, payment)).toEqual(printed);
  });

  it("stops where an index is missing, or puts the difference off (S05)", () => {
    const { site, contract, line } = openTurnkey();
    measured(site, contract, line, 35);
    const payment = pay(site, contract);
    expect(codes(sheet(site, payment))).toEqual(["indices", "deductions"]);
    expect(sheet(site, payment)).toMatchObject({
      payment: { status: "draft", a: 0 },
      missing: [{ index_name: "Endeks", month: "2026-06" }],
    });
    const deferred = {
      months: [
        {
          month: "2026-06",
          index_month: "2026-06",
          work: null,
          is_deferred: true,
        },
      ],
    };
    expect(calculate(site, payment, deferred)).toBeUndefined();
    expect(sheet(site, payment)).toMatchObject({
      totals: { b: lira(50_000), e: lira(1_500_000) },
      escalation: [{ status: "deferred", pn: null, amount: null }],
    });
    site.call("payment.approve", {
      id: payment.id,
      isDeductionsConfirmed: true,
    });
    const printed = sheet(site, payment);

    // The next one waits for the index, then has the difference in a row of its own.
    const next = pay(site, contract, "2026-07-31");
    expect(codes(sheet(site, next))).toContain("putOff");
    index(site, "06.2026", 1_080);
    expect(calculate(site, next)).toBeUndefined();
    expect(sheet(site, next)).toMatchObject({
      totals: { b: lira(141_800), e: lira(91_800) },
      escalation: [
        { work_month: "2026-06", amount: lira(91_800), pn: six(1.08) },
        { work_month: "2026-07", work_amount: 0, amount: null },
      ],
    });
    // The keepback of the acceptance follows: 1.500.000 × 0,08 × %3.
    expect(amounts(sheet(site, next))).toMatchObject({
      acceptance: lira(3_600),
      escalation_bond: lira(5_508),
      advance_offset: 0,
    });
    site.call("payment.approve", { id: next.id, isDeductionsConfirmed: true });
    expect(sheet(site, payment)).toEqual(printed);
    // Paid once: the one after has no such row.
    const last = pay(site, contract, "2026-08-31");
    expect(sheet(site, last).escalation).toHaveLength(1);
  });

  it("pays a lump sum by its shares (S06)", () => {
    const site = openSite();
    const contract = site.contract({ kind: "lump_sum" });
    const lines = [40, 35, 25].map((share, at) =>
      lineOf(site, contract, { code: String(at + 1), weight: six(share / 100) })
    ) as [Row, Row, Row];
    measured(site, contract, lines[0], 50);
    measured(site, contract, lines[1], 20);
    const payment = pay(site, contract);
    expect(sheet(site, payment).totals.a).toBe(lira(2_700_000));
    expect(codes(sheet(site, payment))).toEqual(["noDeductions"]);
    // Without all of it shared out there is no payment.
    site.change("contract.line", lines[2], { weight: six(0.2) });
    expect(codes(sheet(site, payment))).toContain("weights");
  });
});

describe("the approval", () => {
  it("closes it for good and gives the next its earlier column (S02, S04)", () => {
    const { site, contract, line } = openWall();
    const first = measured(site, contract, line, 120);
    const payment = pay(site, contract);
    site.call("payment.approve", {
      id: payment.id,
      isDeductionsConfirmed: true,
    });
    expect(site.get("measurement.measurement", first.id)).toMatchObject({
      is_in_payment: true,
    });
    expect(
      site.problem("measurement.review", {
        isApproved: false,
        ids: [first.id],
        note: "Olmamış",
      })?.code
    ).toBe("WRONG_STATUS");
    for (const refused of [
      site.refusal("payment.approve", {
        id: payment.id,
        isDeductionsConfirmed: true,
      }),
      calculate(site, payment)?.code,
      site.unchanged(PAYMENT, payment, { period_end: "2026-07-01" }),
      site.remove(PAYMENT, payment),
    ])
      expect(refused).toBe("DOCUMENT_FINAL");
    // What is under it cannot be undone any more.
    expect(() => site.engine().undo.undo()).toThrow();
    // Nobody changes it under the services either.
    const { data } = site.engine();
    for (const table of ["payment_line", "payment_deduction"]) {
      const { id, version } = data.db
        .prepare(`SELECT id, version FROM construction_${table} LIMIT 1`)
        .get() as Row;
      expect(() => site.touch(`construction_${table}`, id, version)).toThrow(
        "Onaylı hakediş"
      );
    }

    measured(site, contract, line, 30, "2026-07-10");
    site.add("measurement.measurement", {
      contract: contract.id,
      line: line.id,
      measured_on: "2026-07-11",
      qty: four(5),
    });
    const next = pay(site, contract, "2026-07-31");
    const worked = sheet(site, next);
    expect(worked.lines).toMatchObject([
      { prev: four(120), period: four(30), cum: four(150) },
    ]);
    expect(worked.totals).toMatchObject({
      d: sheet(site, payment).totals.c,
      e: lira(24_000),
    });
    expect(codes(worked)).toEqual(["measurements"]);
  });

  it("is worked out again by itself when something changed since", () => {
    const { site, contract, line } = openWall();
    measured(site, contract, line, 100);
    const payment = pay(site, contract);
    const kept = () => site.get(PAYMENT, payment.id);
    expect(sheet(site, payment).is_stale).toBe(false);
    measured(site, contract, line, 10, "2026-06-25");
    const shown = sheet(site, payment);
    expect(shown).toMatchObject({
      is_stale: true,
      totals: { a: lira(88_000) },
    });
    // Reading writes nothing; the page keeps it.
    expect(kept()).toMatchObject({ a: lira(80_000) });
    const steps = site.engine().undo.steps().length;
    expect(site.call("payment.refresh", { id: payment.id })).toEqual({
      ...shown,
      is_stale: false,
      payment: kept(),
    });
    expect(kept()).toMatchObject({ a: lira(88_000), status: "calculated" });
    expect(site.engine().undo.steps()).toHaveLength(steps);
    // Kept as it is already: nothing is written again.
    const { version } = kept();
    site.call("payment.refresh", { id: payment.id });
    expect(kept().version).toBe(version);
  });

  it("is not worked out again once it is approved", () => {
    const { site, contract, line } = openWall();
    measured(site, contract, line, 100);
    const payment = pay(site, contract);
    site.call("payment.approve", {
      id: payment.id,
      isDeductionsConfirmed: true,
    });
    const printed = sheet(site, payment);
    expect(site.refusal("payment.refresh", { id: payment.id })).toBe(
      "DOCUMENT_FINAL"
    );
    expect(sheet(site, payment)).toEqual(printed);
  });

  it("takes what is said of its months though none was kept before the coefficients", () => {
    const { site, contract, line } = openTurnkey();
    const terms = (rows: readonly Values[]) =>
      site.call("contract.saveCoefficients", { contract: contract.id, rows });
    terms([]);
    index(site, "06.2026", 1_080);
    measured(site, contract, line, 30, "2026-06-20");
    measured(site, contract, line, 35, "2026-07-20");
    const payment = pay(site, contract, "2026-07-31");
    expect(codes(sheet(site, payment))).toContain("coefficients");
    expect(sheet(site, payment).escalation).toEqual([]);

    terms([{ symbol: "a", index_name: "Endeks", coef: six(1) }]);
    // One month is put off, the other takes an earlier index; the rest is as measured.
    expect(
      calculate(site, payment, {
        months: [
          { month: "2026-06", is_deferred: true },
          { month: "2026-07", index_month: "2026-06" },
        ],
      })
    ).toBeUndefined();
    expect(sheet(site, payment)).toMatchObject({
      is_stale: false,
      escalation: [
        {
          work_month: "2026-06",
          index_month: "2026-06",
          work_amount: lira(1_000_000),
          status: "deferred",
          amount: null,
        },
        {
          work_month: "2026-07",
          index_month: "2026-06",
          work_amount: lira(500_000),
          status: "calculated",
          pn: six(1.08),
        },
      ],
    });
  });

  it("asks for the rates used the first time, once", () => {
    const { site, contract, line } = openWall();
    measured(site, contract, line, 100);
    const payment = pay(site, contract);
    const { totals, unconfirmed } = sheet(site, payment);
    expect(codes(sheet(site, payment))).toEqual(["deductions"]);
    expect(unconfirmed).toContainEqual({
      label: "Damga vergisi",
      rate: six(0.00948),
    });
    const approve = (more: Values) =>
      site.problem("payment.approve", { id: payment.id, ...more });
    expect(approve({})).toMatchObject({
      code: "BLOCKED",
      details: { reason: "deductions" },
    });
    // Another amount than the user saw is not approved, nor are the rates.
    const sure = { isDeductionsConfirmed: true };
    expect(approve({ ...sure, payable: totals.payable + 1 })?.code).toBe(
      "BLOCKED"
    );
    const rates = () =>
      site.list("contract.deduction", {
        filters: { contract: [contract.id] },
      }).rows;
    expect(rates().some(({ is_confirmed }) => is_confirmed)).toBe(false);
    expect(approve({ ...sure, payable: totals.payable })).toBeUndefined();
    expect(rates().every(({ is_confirmed }) => is_confirmed)).toBe(true);
    const next = pay(site, contract, "2026-07-31");
    expect(sheet(site, next).unconfirmed).toEqual([]);
    // A changed one is asked again.
    site.change("contract.deduction", rates()[0] as Row, { rate: 1 });
    expect(sheet(site, next).unconfirmed).toHaveLength(1);
  });

  it("is written whole or not at all", () => {
    const { site, contract, line } = openWall();
    const first = measured(site, contract, line, 100);
    const payment = pay(site, contract);
    measured(site, contract, line, 10, "2026-06-25");
    const all = () => [
      site.get(PAYMENT, payment.id),
      site.get("measurement.measurement", first.id),
      site.list("contract.deduction", {
        filters: { contract: [contract.id] },
      }).rows,
    ];
    const before = all();
    // The last of its writes fails: the papers that are kept with it.
    const { data } = site.engine();
    data.db.exec(
      "CREATE TEMP TRIGGER fails BEFORE UPDATE OF payment_id ON construction_measurement BEGIN SELECT RAISE(ABORT, 'fails'); END"
    );
    expect(() =>
      site.call("payment.approve", {
        id: payment.id,
        isDeductionsConfirmed: true,
      })
    ).toThrow();
    data.db.exec("DROP TRIGGER fails");
    expect(all()).toEqual(before);
  });

  it("is of one payment at a time, in order, and ends with the final one", () => {
    const { site, contract, line } = openWall();
    const wrong = (period_end: string) =>
      site.problem(`${PAYMENT}:save`, { contract: contract.id, period_end })
        ?.fields[0]?.field;
    expect(wrong("2026-02-28")).toBe("period_end");
    expect(wrong("2027-06-30")).toBe("period_end");
    measured(site, contract, line, 100);
    const payment = pay(site, contract);
    expect(site.call("payment.next", { contract: contract.id })).toEqual({
      no: 1,
      period_start: "2026-03-01",
      isClosed: false,
      open: payment.id,
    });
    expect(
      site.refusal(`${PAYMENT}:save`, {
        contract: contract.id,
        period_end: "2026-07-31",
      })
    ).toBe("CONFLICT");
    const other = site.contract({ name: "Başka iş" });
    expect(
      site.changeProblem(PAYMENT, payment, { contract: other.id })?.fields[0]
        ?.field
    ).toBe("contract");
    expect(
      site.change(PAYMENT, payment, {
        kind: "final",
        is_last_interim: true,
      })
    ).toMatchObject({ status: "calculated", is_last_interim: false });
    expect(site.remove("contract.contract", contract)).toBe("CONFLICT");
    site.call("payment.approve", {
      id: payment.id,
      isDeductionsConfirmed: true,
    });
    expect(
      site.problem(`${PAYMENT}:save`, {
        contract: contract.id,
        period_end: "2026-07-31",
      })?.message
    ).toContain("kesin hakedişi yapıldı");
  });

  it("lets a draft go and come back while nothing took its place", () => {
    const { site, contract, line } = openWall();
    measured(site, contract, line, 100);
    const payment = pay(site, contract);
    const gone = site.call<Row>(`${PAYMENT}:remove`, {
      id: payment.id,
      version: site.get(PAYMENT, payment.id).version,
    });
    const back = { id: gone.id, version: gone.version };
    const second = pay(site, contract);
    expect(site.refusal(`${PAYMENT}:restore`, back)).toBe("CONFLICT");
    site.remove(PAYMENT, second);
    expect(site.refusal(`${PAYMENT}:restore`, back)).toBeUndefined();
    expect(site.refusal("payment.sheet", { id: "yok" })).toBe("NOT_FOUND");
  });

  it("keeps what was paid before the program once a payment follows (S10)", () => {
    const { site, contract, line } = openWall();
    site.call("contract.importPriorCumulatives", {
      contract: contract.id,
      no: 4,
      periodEnd: "2026-05-31",
      a: lira(80_000),
      b: 0,
      advance: 0,
      lines: [{ line: line.id, done: four(100) }],
    });
    measured(site, contract, line, 20);
    const payment = pay(site, contract);
    expect(payment["no"]).toBe(5);
    expect(sheet(site, payment).lines).toMatchObject([
      { prev: four(100), period: four(20), cum: four(120) },
    ]);
    expect(
      site.refusal("contract.removeOpening", { contract: contract.id })
    ).toBe("CONFLICT");
    const [opening] = site.list(PAYMENT, {
      filters: { status: ["approved"] },
    }).rows as [Row];
    expect(sheet(site, opening).totals.a).toBe(lira(80_000));
    expect(() => site.touch("construction_payment", opening.id, 1)).toThrow(
      "Onaylı hakediş"
    );
  });
});

describe("the deductions of one payment", () => {
  it("are written with their reason, and given back up to what was kept", () => {
    const { site, contract, line } = openWall();
    measured(site, contract, line, 100);
    const payment = pay(site, contract);
    const [finalAccount] = site
      .list("contract.deduction", { filters: { contract: [contract.id] } })
      .rows.filter(({ kind }) => kind === "final_account") as [Row];
    const manual = site.add("contract.deduction", {
      contract: contract.id,
      label: "Sigorta payı",
      kind: "other",
      base: "manual",
    });
    const penalty = {
      kind: "penalty",
      label: "Gecikme cezası",
      amount: lira(1_000),
      note: "2 gün gecikme, 14.06.2026 tutanağı",
    };
    expect(
      calculate(site, payment, {
        extras: [penalty, { ...penalty, label: "Sigorta payı" }, penalty],
      })?.fields.map(({ field }) => field)
    ).toEqual(["extras.1.label", "extras.2.label"]);
    calculate(site, payment, {
      entered: [
        { deduction: finalAccount.id, amount: lira(50_000) },
        { deduction: manual.id, amount: lira(300) },
      ],
      extras: [penalty],
    });
    expect(amounts(sheet(site, payment))).toMatchObject({
      final_account: lira(1_500),
      other: lira(300),
      penalty: lira(1_000),
    });
    site.call("payment.approve", {
      id: payment.id,
      isDeductionsConfirmed: true,
    });

    const next = pay(site, contract, "2026-07-31");
    expect(sheet(site, next).withheld).toContainEqual({
      label: "Kesin hesap kesintisi",
      amount: lira(1_500),
    });
    const refund = (
      amount: number,
      label = "Kesin hesap kesintisi iadesi"
    ) => ({
      kind: "refund",
      label,
      amount: lira(amount),
      note: "Kesin hesabı verildi",
      refund_of: "Kesin hesap kesintisi",
    });
    expect(
      calculate(site, next, {
        extras: [refund(1_000), refund(501, "İkinci iade")],
      })?.fields
    ).toMatchObject([{ field: "extras.1.amount" }]);
    // What was never kept back has nothing to give.
    expect(
      calculate(site, next, {
        extras: [{ ...refund(1), refund_of: "Hiç kesilmeyen" }],
      })?.fields
    ).toMatchObject([{ field: "extras.0.amount" }]);
    calculate(site, next, { extras: [refund(1_500)] });
    expect(sheet(site, next).totals).toMatchObject({
      e: 0,
      h: lira(-1_500),
      payable: lira(1_500),
    });
    expect(codes(sheet(site, next))).toEqual(["nothing"]);
    site.call("payment.approve", { id: next.id, isDeductionsConfirmed: true });
    expect(
      sheet(site, pay(site, contract, "2026-08-31")).withheld
    ).not.toContainEqual(
      expect.objectContaining({ label: "Kesin hesap kesintisi" })
    );
    // A contract has no refund among its own deductions.
    expect(
      site.problem("contract.deduction:save", {
        contract: contract.id,
        label: "İade",
        kind: "refund",
        base: "manual",
      })?.fields[0]?.field
    ).toBe("kind");
    expect(EXTRA_KINDS).toContain("refund");
  });
});

describe("what to look at", () => {
  it("names what stops the payment and what does not", () => {
    const site = openSite();
    const empty = site.contract({
      price_escalation: true,
      base_index_month: "2.2026",
    });
    const first = pay(site, empty);
    expect(codes(sheet(site, first))).toEqual([
      "coefficients",
      "lines",
      "noDeductions",
      "nothing",
    ]);

    const {
      site: wall,
      contract,
      line,
    } = openWall({ price_escalation: true, base_index_month: "2.2026" });
    wall.call("contract.saveSchedule", {
      contract: contract.id,
      rows: [
        { month: "2026-06", planned_amount: lira(2_000_000) },
        { month: "2026-07", planned_amount: lira(1) },
      ],
    });
    measured(wall, contract, line, 1_300);
    const payment = pay(wall, contract);
    expect(codes(sheet(wall, payment))).toEqual([
      "coefficients",
      "overLines",
      "limit",
      "schedule",
      "deductions",
    ]);
    const { checks } = sheet(wall, payment);
    expect(checks.at(-2)?.text).toContain(
      "2.000.000,00 TL yapılmış olmalıydı, 1.040.000,00 TL yapıldı"
    );
    expect(checks.at(-2)?.text).toContain("endeks");
  });

  it("does not name more lines than one can read", () => {
    const { site, contract } = openWall();
    for (const code of ["A", "B", "C", "D"])
      measured(
        site,
        contract,
        lineOf(site, contract, {
          code,
          unit: "m",
          contract_qty: 0,
          unit_price: 0,
        }),
        1
      );
    site.call("contract.saveSchedule", {
      contract: contract.id,
      rows: [{ month: "2026-05", planned_amount: 1 }],
    });
    const texts = sheet(site, pay(site, contract)).checks.map(
      ({ text }) => text
    );
    expect(texts[0]).toBe(
      "Sözleşmedeki miktarı aşan kalemler: A, B, C ve 1 kalem daha."
    );
    expect(texts[1]).toMatch(/yapıldı\.$/u);
  });
});

describe("a subcontractor's payment (S07)", () => {
  it("is worked out of the main contract's measurements given to it", () => {
    const { site, contract, line } = openWall();
    const sub = site.contract({
      name: "Duvar taşeronu",
      role: "subcontract",
      parent: contract.id,
      contractor: site.firm("Usta Duvar", "subcontractor").id,
      is_public: false,
    });
    lineOf(site, sub, {
      code: "D.1",
      unit_price: four(600),
      contract_qty: four(400),
    });
    withRates(site, sub, "private");
    const row = measured(site, contract, line, 100, "2026-06-20", {
      subcontract: sub.id,
    });
    const payment = pay(site, sub);
    expect(sheet(site, payment).totals.a).toBe(lira(60_000));
    site.call("payment.approve", {
      id: payment.id,
      isDeductionsConfirmed: true,
    });
    const [stored] = site.read<Record<string, unknown>>(
      "SELECT payment_id, sub_payment_id FROM construction_measurement WHERE id = ?",
      row.id
    );
    expect(stored).toEqual({ payment_id: null, sub_payment_id: payment.id });
    // The main contract's own payment has it still to come.
    const main = pay(site, contract);
    expect(sheet(site, main).totals.a).toBe(lira(80_000));
  });
});

describe("an objection", () => {
  it("waits until nothing stops the payment", () => {
    const { site, contract, line } = openTurnkey();
    measured(site, contract, line, 35);
    const payment = pay(site, contract);
    const petition = {
      payment: payment.id,
      petition_on: "2026-07-05",
      subject: "Fiyat farkı",
      reason: "Endeks yanlış.",
    };
    expect(codes(sheet(site, payment))).toContain("indices");
    expect(site.problem(`${OBJECTION}:save`, petition)?.code).toBe(
      "WRONG_STATUS"
    );
    index(site, "06.2026", 1_080);
    site.call("payment.refresh", { id: payment.id });
    expect(site.add(OBJECTION, petition)).toMatchObject({
      payment: payment.id,
    });
  });

  it("is written to a payment worked out, and closed with its result", () => {
    const { site, contract, line } = openWall();
    measured(site, contract, line, 100);
    const payment = pay(site, contract);
    const values = {
      payment: payment.id,
      petition_on: "2026-07-05",
      subject: "D.1 pozunun miktarı",
      claimed_amount: lira(88_000),
      reason: "Zemin kat bölmesi ölçülmedi.",
    };

    const wrong = (more: Values) =>
      site
        .problem(`${OBJECTION}:save`, { ...values, ...more })
        ?.fields.map(({ field }) => field);
    expect(wrong({ petition_on: "2026-02-01" })).toEqual(["petition_on"]);
    expect(wrong({ closed_on: "2026-07-04" })).toEqual(["closed_on"]);
    expect(wrong({ result: "Kabul edildi" })).toEqual(["closed_on"]);
    const objection = site.add(OBJECTION, values);
    expect(site.get(PAYMENT, payment.id)).toMatchObject({ is_objected: true });
    expect(site.remove(PAYMENT, payment)).toBe("CONFLICT");
    const { fileName, html } = site.call<{ fileName: object; html: string }>(
      "outputs.render",
      { output: "objection", record: objection.id }
    );
    expect(fileName).toEqual({
      of: contract["name"],
      document: "Hakedişe itiraz dilekçesi",
      detail: "1",
    });
    expect(html).toContain("1 numaralı geçici hakediş");
    expect(html).toContain("88.000,00 TL");
    site.call("payment.approve", {
      id: payment.id,
      isDeductionsConfirmed: true,
    });
    // It is written to an approved one too, never moved to another.
    site.change(OBJECTION, objection, {
      closed_on: "2026-08-01",
      result: "Kabul edildi, 2 no.lu hakedişte ödendi.",
    });
    expect(site.get(PAYMENT, payment.id)).toMatchObject({ is_objected: false });
    const next = pay(site, contract, "2026-07-31");
    expect(
      site.changeProblem(OBJECTION, objection, { payment: next.id })?.fields[0]
        ?.field
    ).toBe("payment");
    expect(
      site.refusal("outputs.render", { output: "objection", record: "yok" })
    ).toBe("NOT_FOUND");
  });
});

describe("the papers", () => {
  const print = (site: Site, output: string, { id }: Row): string =>
    site.call<{ html: string }>("outputs.render", { output, record: id }).html;

  it("name a subcontractor's report and its two parties in either form, and never the main job's", () => {
    const { site, contract, line } = openTurnkey();
    index(site, "06.2026", 1_080);
    measured(site, contract, line, 35);
    const main = pay(site, contract);
    const sub = site.contract({
      name: "Duvar işleri",
      role: "subcontract",
      parent: contract.id,
      employer: null,
      contractor: site.firm("Usta Duvar", "subcontractor").id,
      is_public: false,
    });
    const wall = site.add("contract.line", {
      contract: sub.id,
      group_name: "Duvar işleri",
      code: "D.1",
      description: "Tuğla duvar",
      unit: "m²",
      contract_qty: four(400),
      unit_price: four(600),
    });
    measured(site, sub, wall, 10);
    const own = pay(site, sub);
    for (const output of ["payment-report", "sub-payment"]) {
      const ofSub = print(site, output, own);
      for (const text of [
        "TAŞERON HAKEDİŞ RAPORU",
        "Ana yüklenici",
        "Usta Duvar",
        "6.000,00 TL",
      ])
        expect(ofSub).toContain(text);
      expect(ofSub).not.toContain("İdare / işveren");
      const ofMain = print(site, output, main);
      expect(ofMain).toContain("GEÇİCİ HAKEDİŞ RAPORU");
      expect(ofMain).toContain("İdare / işveren");
      expect(ofMain.toLocaleLowerCase("tr")).not.toContain("taşeron");
    }
    site.call("payment.approve", { id: own.id, isDeductionsConfirmed: true });
    const last = pay(site, sub, "2026-07-31", { kind: "final" });
    expect(print(site, "sub-payment", last)).toContain(
      "TAŞERON KESİN HAKEDİŞ RAPORU"
    );
    expect(
      site.engine().outputs.render({ output: "sub-payment", record: main.id })
        .title
    ).toBe("Hakediş raporu 4");
    expect(
      site.engine().outputs.render({ output: "sub-payment", record: own.id })
        .title
    ).toBe("Taşeron hakediş raporu 1");
    // The file says whose job it is; one that is not approved yet says that too.
    const fileOf = (record: string) =>
      site.engine().outputs.render({ output: "sub-payment", record }).fileName;
    expect(fileOf(own.id)).toEqual({
      of: "Duvar işleri",
      document: "Taşeron hakediş raporu",
      detail: "1",
    });
    expect(fileOf(last.id)?.detail).toBe("2 taslak");
  });

  it("are kept as they were when the payment was approved", () => {
    const { site, contract, line } = openTurnkey({ extension_days: 10 });
    measured(site, contract, line, 35);
    const payment = pay(site, contract);
    expect(
      site.refusal("outputs.render", {
        output: "payment-report",
        record: payment.id,
      })
    ).toBe("WRONG_STATUS");
    index(site, "06.2026", 1_080);
    expect(print(site, "payment-report", payment)).toContain("TASLAK");
    site.call("payment.approve", {
      id: payment.id,
      isDeductionsConfirmed: true,
    });
    const papers = [
      "payment-report",
      "sub-payment",
      "summary",
      "work-done-list",
      "escalation",
    ];
    const before = papers.map((output) => print(site, output, payment));
    expect(before[0]).toContain("GEÇİCİ HAKEDİŞ RAPORU");
    expect(before[0]).toContain("1.409.027,74 TL");
    expect(before[0]).toContain("10 gün");
    expect(before[4]).toContain("1,080000");
    site.change("contract.contract", contract, {
      name: "Adı değişen iş",
      prepared_by: "Başka biri",
    });
    expect(papers.map((output) => print(site, output, payment))).toEqual(
      before
    );
    // A petition written after the approval is a paper of its own: not a byte of these moves.
    const petition = site.add(OBJECTION, {
      payment: payment.id,
      petition_on: "2026-07-05",
      subject: "Miktar",
      reason: "Eksik ölçüm",
    });
    expect(papers.map((output) => print(site, output, payment))).toEqual(
      before
    );
    expect(before.join("")).not.toContain("ihtirazı kayıtla");
    expect(site.get(OBJECTION, petition.id)).toMatchObject({
      is_in_report: false,
    });
    site.change(OBJECTION, petition, { petition_on: "2026-07-06" });
    expect(papers.map((output) => print(site, output, payment))).toEqual(
      before
    );
  });

  it("carry the sentence of an objection written before the approval", () => {
    const { site, contract, line } = openWall();
    measured(site, contract, line, 100);
    const payment = pay(site, contract);
    const sentence =
      "İdareye verilen 05.07.2026 tarihli dilekçemde yazılı ihtirazı kayıtla.";
    expect(print(site, "payment-report", payment)).not.toContain(sentence);
    const values = {
      payment: payment.id,
      petition_on: "2026-07-05",
      subject: "Miktar",
      reason: "Eksik ölçüm",
    };
    // One settled before the approval leaves nothing to reserve.
    site.add(OBJECTION, {
      ...values,
      petition_on: "2026-07-04",
      closed_on: "2026-07-05",
    });
    const petition = site.add(OBJECTION, values);
    expect(print(site, "payment-report", payment)).toContain(sentence);
    site.call("payment.approve", {
      id: payment.id,
      isDeductionsConfirmed: true,
    });
    const papers = () => [
      print(site, "payment-report", payment),
      print(site, "objection", petition),
    ];
    const before = papers();
    expect(before[0]).toContain(sentence);
    const kept = site.get(OBJECTION, petition.id) as Row;
    expect(kept).toMatchObject({ is_in_report: true });
    // The petition the report speaks of stands as it is; only its result is written.
    expect(
      site.changeProblem(OBJECTION, kept, { petition_on: "2026-07-01" })?.code
    ).toBe("DOCUMENT_FINAL");
    expect(site.remove(OBJECTION, kept)).toBe("DOCUMENT_FINAL");
    site.change(OBJECTION, kept, {
      closed_on: "2026-08-01",
      result: "Kabul edildi",
    });
    expect(papers()).toEqual(before);
  });

  it("keep a petition as it was printed, and take a new one in its place", () => {
    const { site, contract, line } = openWall();
    measured(site, contract, line, 100);
    const payment = pay(site, contract);
    const values = {
      payment: payment.id,
      petition_on: "2026-07-04",
      subject: "Miktar",
      claimed_amount: lira(88_000),
      reason: "Eksik ölçüm",
    };
    const first = site.add(OBJECTION, values);
    // Looking at it keeps nothing: what is written still changes.
    print(site, "objection", first);
    site.change(OBJECTION, first, { subject: "Duvar miktarı" });
    // It has to be printed before another is written in its place.
    expect(
      site.problem(`${OBJECTION}:save`, { ...values, replaces: first.id })
        ?.fields[0]?.field
    ).toBe("replaces");
    site.call("payment.petitionPrinted", { id: first.id });
    site.call("payment.petitionPrinted", { id: first.id });
    const before = print(site, "objection", first);
    expect(before).toContain("Duvar miktarı");
    for (const more of [
      { petition_on: "2026-07-05" },
      { subject: "Başka" },
      { claimed_amount: null },
      { reason: "Başka" },
    ])
      expect(site.changeProblem(OBJECTION, first, more)?.code).toBe(
        "DOCUMENT_FINAL"
      );
    expect(site.remove(OBJECTION, first)).toBe("DOCUMENT_FINAL");
    expect(site.remove(PAYMENT, payment)).toBe("CONFLICT");
    const next = { ...values, petition_on: "2026-07-05", replaces: first.id };
    const second = site.add(OBJECTION, next);
    expect(site.get(OBJECTION, first.id)).toMatchObject({
      is_printed: true,
      replaced_on: "2026-07-05",
    });
    expect(site.problem(`${OBJECTION}:save`, next)?.fields[0]?.field).toBe(
      "replaces"
    );
    // The report speaks of the one that stands.
    site.call("payment.approve", {
      id: payment.id,
      isDeductionsConfirmed: true,
    });
    expect(print(site, "payment-report", payment)).toContain(
      "İdareye verilen 05.07.2026 tarihli"
    );
    expect(site.get(OBJECTION, first.id)).toMatchObject({
      is_in_report: false,
    });
    // Neither a new letterhead nor a new name of the work reaches a printed petition.
    site.change("contract.contract", contract, { name: "Adı değişen iş" });
    expect(print(site, "objection", first)).toBe(before);
    // One of the report is printed after the approval too, and answered.
    site.call("payment.petitionPrinted", { id: second.id });
    site.change(OBJECTION, second, { closed_on: "2026-08-01" });
    expect(site.get(PAYMENT, payment.id)).toMatchObject({ is_objected: false });
    expect(site.refusal("payment.petitionPrinted", { id: "yok" })).toBe(
      "NOT_FOUND"
    );
  });

  it("name the employer in the sentence of a subcontract", () => {
    expect(reservationText("subcontract", "2026-07-05")).toBe(
      "İşverene verilen 05.07.2026 tarihli dilekçemde yazılı ihtirazı kayıtla."
    );
  });

  it("say what was put off and what was paid of it, in their own titles", () => {
    const { site, contract, line } = openTurnkey();
    measured(site, contract, line, 35);
    const payment = pay(site, contract);
    calculate(site, payment, {
      months: [
        {
          month: "2026-06",
          index_month: "2026-06",
          work: null,
          is_deferred: true,
        },
      ],
    });
    expect(print(site, "escalation", payment)).toContain(
      "FİYAT FARKI SONRAYA BIRAKILDI"
    );
    site.call("payment.approve", {
      id: payment.id,
      isDeductionsConfirmed: true,
    });
    index(site, "06.2026", 1_080);
    const next = pay(site, contract, "2026-07-31", { kind: "final" });
    expect(print(site, "escalation", next)).toContain(
      "ÖNCEKİ HAKEDİŞTE SONRAYA BIRAKILAN"
    );
    expect(print(site, "payment-report", next)).toContain(
      "KESİN HAKEDİŞ RAPORU"
    );
  });

  it("give the works done to Excel, by quantities and by shares", () => {
    const excel = (site: Site, { id }: Row) =>
      site.call<{ fileName: object; tables: { rows: unknown[][] }[] }>(
        "outputs.excel",
        { output: "work-done-list", record: id }
      );
    const { site, contract, line } = openWall();
    measured(site, contract, line, 100);
    const payment = pay(site, contract);
    expect(excel(site, payment)).toMatchObject({
      fileName: {
        of: contract["name"],
        document: "Yapılan işler listesi",
        detail: "1 taslak",
      },
      tables: [
        {
          rows: [
            [
              "Bina",
              "D.1",
              "Bina işleri",
              "m²",
              0,
              100,
              100,
              800,
              0,
              80_000,
              80_000,
            ],
          ],
        },
      ],
    });
    const turnkey = openTurnkey();
    index(turnkey.site, "06.2026", 1_000);
    measured(turnkey.site, turnkey.contract, turnkey.line, 35);
    const shared = pay(turnkey.site, turnkey.contract);
    calculate(turnkey.site, shared);
    expect(excel(turnkey.site, shared).tables[0]?.rows[0]?.slice(3, 8)).toEqual(
      ["%", 20, 15, 35, null]
    );
  });

  it("show how a new unit price was made", () => {
    const site = openSite();
    const list = site.priceList();
    const cement = site.item(list, "R.1", 100);
    const price = site.add("pricebook.new-price", {
      code: "YBF-01",
      description: "Rampa kaplaması",
      unit: "m²",
      overhead_rate: 2_500,
      lines: [{ item: cement.id, qty: four(2) }],
    });
    const html = print(site, "analysis", price);
    expect(html).toContain("YBF-01");
    // 2 × 100 = 200; %25 of it 50.
    expect(html).toContain("250,00 TL");
    expect(
      site.engine().outputs.render({ output: "analysis", record: price.id })
        .fileName
    ).toEqual({
      of: price["description"],
      document: "Birim fiyat analiz föyü",
      detail: "YBF-01",
    });
  });
});
