// What came of a payment, or was paid for it, is kept with the payment (`payment.receipt`): what is
// left of it, whose money is waited for, and the firm's accounts on the papers it is paid by.
import type { Today } from "@handijitcom/engine-project-and-records";
import { describe, expect, it } from "vitest";

import { four, openSite } from "../support/construction";
import type { Row, Site, Values } from "../support/construction";

const RECEIPT = "payment.receipt";
const lira = (value: number): number => Math.round(value * 100);

/** A wall of 100 m² at 800 TL, measured and paid by one approved payment: 96.000 with the VAT. */
const openPaid = (more: Values = {}, parent?: { site: Site; main: Row }) => {
  const site = parent?.site ?? openSite();
  if (parent === undefined) site.call("shell.day.start");
  const contract = site.contract({
    amount: lira(80_000),
    ...(more["role"] === "subcontract"
      ? { contractor: site.add("party.account", { name: "Yılmaz Duvar" }).id }
      : {}),
    ...more,
  });
  const line = site.add("contract.line", {
    contract: contract.id,
    group_name: "Bina",
    code: `D.${contract.id.slice(0, 6)}`,
    description: "Duvar",
    unit: "m²",
    contract_qty: four(100),
    unit_price: four(800),
  });
  site.call("contract.applyDeductionTemplate", {
    contract: contract.id,
    template: "private",
  });
  const measured = site.add("measurement.measurement", {
    contract: contract.id,
    line: line.id,
    measured_on: "2026-11-10",
    qty: four(100),
  });
  site.call("measurement.review", { isApproved: true, ids: [measured.id] });
  const payment = site.add("payment.payment", {
    contract: contract.id,
    period_end: "2026-11-30",
  });
  const approve = (): void => {
    site.call("payment.approve", {
      id: payment.id,
      isDeductionsConfirmed: true,
    });
  };
  approve();
  const read = (): Row => site.get("payment.payment", payment.id);
  return { site, contract, payment, approve, read };
};
const payableOf = (row: Row): number => row["payable"] as number;
const unpaid = (site: Site): readonly string[] =>
  site
    .call<Today>("dashboard.today")
    .items.filter(({ group }) => group === "unreceived" || group === "unpaid")
    .map(({ text }) => text);

describe("the money of a payment", () => {
  it("says what came and what is left, on the payment, its contract, Bugün and the bar", () => {
    const { contract, payment, read, site } = openPaid();
    const payable = payableOf(read());
    expect(payable).toBeGreaterThan(lira(50_000));
    expect(read()).toMatchObject({ received: 0, left: payable });
    expect(unpaid(site)).toHaveLength(1);
    const receipt = site.add(RECEIPT, {
      payment: payment.id,
      amount: lira(50_000),
      received_on: "2026-12-05",
    });
    const left = payable - lira(50_000);
    expect(read()).toMatchObject({ received: lira(50_000), left });
    expect(site.get("contract.contract", contract.id)).toMatchObject({
      received: lira(50_000),
      left,
    });
    expect(site.call("dashboard.bar")).toMatchObject({
      total: payable,
      received: lira(50_000),
      left,
      subPaid: 0,
      subLeft: 0,
    });
    // The rest came on a day nobody remembers.
    const rest = site.add(RECEIPT, { payment: payment.id, amount: left });
    expect(rest["received_on"]).toBeNull();
    expect(read()["left"]).toBe(0);
    expect(unpaid(site)).toEqual([]);
    expect(
      site.list("payment.payment", { filters: { money: ["receivable"] } }).total
    ).toBe(0);
    // Written wrong: corrected, then removed and brought back.
    site.change(RECEIPT, receipt, { amount: lira(40_000) });
    expect(read()["left"]).toBe(lira(10_000));
    const gone = site.call<Row>(`${RECEIPT}:remove`, {
      id: receipt.id,
      version: 2,
    });
    expect(read()["received"]).toBe(left);
    site.call(`${RECEIPT}:restore`, { id: gone.id, version: gone.version });
    expect(read()["left"]).toBe(lira(10_000));
  });

  it("asks about more than is left and takes it on a yes", () => {
    const { payment, read, site } = openPaid();
    const amount = payableOf(read()) + lira(1_000);
    const said = { payment: payment.id, amount };
    expect(site.problem(`${RECEIPT}:save`, said)).toMatchObject({
      message: expect.stringContaining("Fazla mı geldi?") as string,
      details: { accept: "over_payment", field: "amount" },
    });
    const kept = site.add(RECEIPT, { ...said, accept: ["over_payment"] });
    expect(read()["left"]).toBe(-lira(1_000));
    // A lower amount or another note is nothing to ask about.
    site.change(RECEIPT, kept, { note: "Havale" });
    site.change(RECEIPT, kept, { amount: amount - lira(500) });
    expect(read()["left"]).toBe(-lira(500));
    expect(site.call("dashboard.bar")).toMatchObject({ left: -lira(500) });
  });

  it("is written into an approved payment alone, on a day that came", () => {
    const { payment, read, site } = openPaid();
    const refused = (values: Values) =>
      site.problem(`${RECEIPT}:save`, {
        payment: payment.id,
        amount: 1,
        ...values,
      });
    expect(refused({ received_on: "2026-12-24" })?.fields).toMatchObject([
      { field: "received_on" },
    ]);
    const receipt = site.add(RECEIPT, { payment: payment.id, amount: 100 });
    site.call("payment.approve.reverse", { id: payment.id });
    expect(refused({})?.code).toBe("WRONG_STATUS");
    expect(read()).toMatchObject({ received: 100, left: null });
    // The money came whatever becomes of the approval: the payment is not lost with it.
    expect(
      site.problem("payment.payment:remove", {
        id: payment.id,
        version: read().version,
      })?.message
    ).toContain("para yazılmış");
    site.call(`${RECEIPT}:remove`, { id: receipt.id, version: 1 });
    site.call("payment.payment:remove", {
      id: payment.id,
      version: read().version,
    });
  });

  it("is written after the contract is closed, and never moves to another payment", () => {
    const { contract, payment, read, site } = openPaid();
    const other = openPaid({ name: "Başka iş" }, { site, main: contract });
    site.call("contract.status", {
      contract: contract.id,
      status: "final_accepted",
      on: "2026-12-20",
    });
    const receipt = site.add(RECEIPT, { payment: payment.id, amount: 100 });
    expect(read()["received"]).toBe(100);
    expect(
      site.problem(`${RECEIPT}:save`, {
        id: receipt.id,
        version: 1,
        payment: other.payment.id,
      })?.fields
    ).toMatchObject([{ field: "payment" }]);
  });

  it("counts a subcontractor's as money to pay", () => {
    const { contract: main, site } = openPaid();
    const { payment, read } = openPaid(
      { name: "Duvar", role: "subcontract", parent: main.id },
      { site, main }
    );
    expect(read()["is_owed"]).toBe(true);
    expect(site.call("dashboard.bar")).toMatchObject({
      subPaid: 0,
      subLeft: read()["left"],
    });
    expect(
      unpaid(site).filter((text) => text.includes("ödenmedi"))
    ).toHaveLength(1);
    expect(
      site.problem(`${RECEIPT}:save`, {
        payment: payment.id,
        amount: payableOf(read()) + 1,
      })?.message
    ).toContain("Fazla mı ödediniz?");
  });

  it("calls no payment unpaid that an older release approved", () => {
    const { payment, read, site } = openPaid();
    // As the migration leaves it: nobody was asked whether the money came.
    site
      .engine()
      .data.db.prepare("UPDATE construction_payment SET is_awaited = 0")
      .run();
    expect(read()).toMatchObject({ received: 0, left: null });
    expect(unpaid(site)).toEqual([]);
    expect(site.call("dashboard.bar")).toMatchObject({ total: 0, left: 0 });
    site.add(RECEIPT, { payment: payment.id, amount: 100 });
    expect(read()["left"]).toBe(payableOf(read()) - 100);
  });

  it("is in the summary of the payments", () => {
    const { contract, payment, read, site } = openPaid();
    site.add(RECEIPT, { payment: payment.id, amount: 100 });
    const { rows } = site.call<{ rows: { values: Values }[] }>(
      "dashboard.report.page",
      { id: "payment-summary", request: { filters: { contract: contract.id } } }
    );
    expect(rows[0]?.values).toMatchObject({
      received: 100,
      left: payableOf(read()) - 100,
    });
  });
});

describe("the firm's accounts", () => {
  const IBAN = "TR330006100519786457841326";
  const withAccount = (site: Site): void => {
    site.call("core.settings.save", {
      key: "company.bank_accounts",
      value: [{ bank: "Örnek Bank", iban: IBAN, isShown: true }],
    });
  };
  const hasIban = (site: Site, output: string, record: string, params = {}) =>
    site
      .call<{ html: string }>("outputs.render", { output, record, params })
      .html.replaceAll(/\s/gu, "")
      .includes(IBAN);

  it("stand on a private employer's report, in either form, and on no other payment paper", () => {
    const site = openSite();
    site.call("shell.day.start");
    withAccount(site);
    const main = { id: "", version: 1 };
    const { payment } = openPaid({ is_public: false }, { site, main });
    expect(hasIban(site, "payment-report", payment.id)).toBe(true);
    expect(hasIban(site, "sub-payment", payment.id)).toBe(true);
    expect(hasIban(site, "summary", payment.id)).toBe(false);
    expect(hasIban(site, "work-done-list", payment.id)).toBe(false);
  });

  it("never stand on a public job's report nor on a subcontractor's", () => {
    const site = openSite();
    site.call("shell.day.start");
    withAccount(site);
    const given = { site, main: { id: "", version: 1 } };
    const { contract, payment } = openPaid({ is_public: true }, given);
    const sub = openPaid(
      { name: "Duvar", role: "subcontract", parent: contract.id },
      given
    );
    for (const { id } of [payment, sub.payment])
      for (const output of ["payment-report", "sub-payment"])
        expect(hasIban(site, output, id)).toBe(false);
  });
});
