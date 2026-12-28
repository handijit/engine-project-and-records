import type { PaymentSheet } from "@handijitcom/engine-project-and-records";
import { describe, expect, it } from "vitest";

import { four, openSite } from "../support/construction";
import type { Row, Site, Values } from "../support/construction";

const lira = (value: number): number => Math.round(value * 100);
const LINE = "contract.line";

/** A small private job: no announcement, no deductions. */
const smallJob = (more: Values = {}) => {
  const site = openSite();
  // The ready lists (units among them) come with the first day.
  site.call("shell.day.start");
  const contract = site.contract({
    is_public: false,
    announced_on: null,
    kind: "unit_price",
    amount: lira(100_000),
    ...more,
  });
  const line = (values: Values): Row =>
    site.add(LINE, { contract: contract.id, ...values });
  const wall = (values: Values = {}): Row =>
    line({
      description: "Tuğla duvar",
      unit: "m2",
      contract_qty: four(100),
      unit_price: four(500),
      ...values,
    });
  return { contract, line, site, wall };
};
const measured = (
  site: Site,
  contract: Row,
  line: Row,
  qty: number,
  more: Values = {}
): Row => {
  const row = site.add("measurement.measurement", {
    contract: contract.id,
    line: line.id,
    measured_on: "2026-06-20",
    qty: four(qty),
    ...more,
  });
  site.call("measurement.review", { isApproved: true, ids: [row.id] });
  return row;
};
const pay = (site: Site, { id }: Row, period_end = "2026-06-30"): Row =>
  site.add("payment.payment", { contract: id, period_end });
const sheet = (site: Site, { id }: Row): PaymentSheet =>
  site.call("payment.sheet", { id });
const approve = (site: Site, { id }: Row) =>
  site.problem("payment.approve", { id, isDeductionsConfirmed: true });
const back = (site: Site, { id }: Row) =>
  site.problem("payment.approve.reverse", { id });

describe("a line written without what an office has", () => {
  it("gets a number and a work group, and goes on from the last ones", () => {
    const { line, wall } = smallJob();
    expect(wall()).toMatchObject({
      code: "1",
      group_name: "Genel",
      unit: "m²",
      amount: lira(50_000),
    });
    line({
      code: "15.150",
      group_name: "Bina",
      description: "Beton",
      unit: "m3",
    });
    expect(line({ code: "7", description: "Sıva", unit: "m2" })).toMatchObject({
      group_name: "Bina",
    });
    expect(line({ description: "Boya", unit: "m2" })).toMatchObject({
      code: "8",
      group_name: "Bina",
    });
  });

  it("is not taken for another work of the main contract or of a subcontract", () => {
    const { contract, line, site, wall } = smallJob();
    wall();
    const sub = site.contract({
      role: "subcontract",
      parent: contract.id,
      contractor: site.firm("Usta", "subcontractor").id,
      is_public: false,
      announced_on: null,
      kind: "unit_price",
    });
    const own = site.add(LINE, {
      contract: sub.id,
      description: "İskele",
      unit: "gün",
    });
    expect(own).toMatchObject({ code: "2", parent_line: null });
    expect(line({ description: "Çatı", unit: "m2" })).toMatchObject({
      code: "3",
    });
  });

  it("still says what it lacks", () => {
    const { contract, site } = smallJob();
    const lacking = (values: Values) =>
      site.problem(`${LINE}:save`, { contract: contract.id, ...values })
        ?.message;
    expect(lacking({ unit: "m2" })).toBe("Tanımı yazın.");
    expect(lacking({ description: "Duvar" })).toBe("Birimi yazın.");
  });
});

describe("an estimate without a price list", () => {
  const LINES = "estimate.line";
  const open = () => {
    const site = openSite();
    site.call("shell.day.start");
    const estimate = site.add("estimate.estimate", { name: "Bahçe duvarı" });
    const line = (values: Values): Row =>
      site.add(LINES, { estimate: estimate.id, ...values });
    return { estimate, line, site };
  };

  it("takes a work of the user's own, and keeps it for the next one", () => {
    const { line, site } = open();
    const wall = line({
      description: "Bahçe duvarı",
      unit: "m2",
      unit_price: four(1_500),
      qty: four(10),
    });
    expect(wall).toMatchObject({
      code: "1",
      group_name: "Genel",
      unit: "m²",
      is_own: true,
      amount: lira(15_000),
    });
    expect(
      line({ code: "K-1", description: "Kapı", unit: "adet" })
    ).toMatchObject({ code: "K-1", unit_price: 0 });
    expect(site.list("pricebook.price-list").rows).toMatchObject([
      { title: "Kendi pozlarım 2026", kind: "private", item_count: 2 },
    ]);
    // By its number it is found again, with its price.
    const next = site.add("estimate.estimate", { name: "İkinci" });
    expect(
      site.add(LINES, { estimate: next.id, code: "1", qty: four(1) })
    ).toMatchObject({ description: "Bahçe duvarı", amount: lira(1_500) });
  });

  it("puts a wrong price or name right in its row, a list's work apart", () => {
    const { estimate, line, site } = open();
    const wall = line({ description: "Duvr", unit: "m2", qty: four(2) });
    expect(
      site.change(LINES, wall, {
        description: "Duvar",
        unit_price: four(100),
      })
    ).toMatchObject({ description: "Duvar", amount: lira(200) });
    const official = site.priceList({ kind: "official" });
    const item = site.item(official, "15.1", 50);
    const listed = site.add(LINES, { estimate: estimate.id, item: item.id });
    expect(
      site.changeProblem(LINES, listed, { unit_price: four(60) })?.code
    ).toBe("WRONG_STATUS");
  });

  it("says what a row lacks", () => {
    const { estimate, site } = open();
    const lacking = (values: Values) =>
      site.problem(`${LINES}:save`, { estimate: estimate.id, ...values })
        ?.message;
    expect(lacking({ qty: four(10) })).toBe("Poz no ya da tanım yazın.");
    expect(lacking({ code: "99" })).toBe(
      "Bu poz no hiçbir listede yok; kendi işinizse tanımını da yazın."
    );
    expect(lacking({ description: "Duvar" })).toBe("Birimi yazın.");
    expect(lacking({ item: "01890000-0000-7000-8000-000000000000" })).toBe(
      "Poz no yazın."
    );
  });

  it("keeps its work when a number is written over it that no list has", () => {
    const { line, site } = open();
    const wall = line({ description: "Duvar", unit: "m2", qty: four(2) });
    expect(site.changeProblem(LINES, wall, { code: "99" })?.message).toBe(
      "Bu poz no hiçbir listede yok."
    );
  });
});

describe("a payment approved by mistake", () => {
  it("is worked on again, its measurement put right, and approved anew", () => {
    const { contract, site, wall } = smallJob();
    const line = wall();
    const wrong = measured(site, contract, line, 60);
    const payment = pay(site, contract);
    const objection = site.add("payment.objection", {
      payment: payment.id,
      petition_on: "2026-07-01",
      subject: "Miktar",
      claimed_amount: lira(10),
      reason: "Eksik",
    });
    expect(approve(site, payment)).toBeUndefined();
    const first = sheet(site, payment).totals.payable;
    const refused = (): string | undefined =>
      site.problem("measurement.review", {
        isApproved: false,
        ids: [wrong.id],
        note: "Yanlış",
      })?.code;
    expect(refused()).toBe("WRONG_STATUS");
    const printed = (): string =>
      site.call<{ html: string }>("outputs.render", {
        output: "summary",
        record: payment.id,
      }).html;
    expect(printed()).toContain("30.000,00");
    expect(back(site, payment)).toBeUndefined();
    expect(site.get("payment.payment", payment.id)).toMatchObject({
      status: "calculated",
      approved_at: null,
    });
    expect(site.get("payment.objection", objection.id)).toMatchObject({
      is_in_report: false,
    });
    expect(back(site, payment)?.code).toBe("WRONG_STATUS");
    expect(refused()).toBeUndefined();
    measured(site, contract, line, 40);
    expect(approve(site, payment)).toBeUndefined();
    expect(sheet(site, payment).totals.payable).toBeLessThan(first);
    expect(printed()).toContain("20.000,00");
  });

  it("stays while a later one stands on it, and one before the program does", () => {
    const { contract, site, wall } = smallJob();
    measured(site, contract, wall(), 10);
    const first = pay(site, contract);
    approve(site, first);
    const second = pay(site, contract, "2026-07-31");
    expect(back(site, first)?.message).toContain("2. hakediş açılmış");
    site.remove("payment.payment", second);
    expect(back(site, first)).toBeUndefined();

    const old = smallJob();
    const line = old.wall();
    old.site.call("contract.importPriorCumulatives", {
      contract: old.contract.id,
      no: 3,
      periodEnd: "2026-05-31",
      a: lira(5_000),
      b: 0,
      advance: 0,
      lines: [{ line: line.id, done: four(10) }],
    });
    const [opening] = old.site.list("payment.payment").rows as [Row];
    expect(back(old.site, opening)?.code).toBe("WRONG_STATUS");
  });

  it("is in the summary report only while it is approved", () => {
    const { contract, site, wall } = smallJob();
    measured(site, contract, wall(), 10);
    const payment = pay(site, contract);
    const rows = (): readonly unknown[] =>
      site.call<{ rows: unknown[] }>("dashboard.report.page", {
        id: "payment-summary",
        request: { filters: { contract: contract.id } },
      }).rows;
    expect(rows()).toHaveLength(0);
    approve(site, payment);
    expect(rows()).toHaveLength(1);
  });
});

describe("what the approval is asked with", () => {
  it("says which days a period may end on", () => {
    const { contract, site, wall } = smallJob();
    measured(site, contract, wall(), 10);
    const wrong = (period_end: string) =>
      site.problem("payment.payment:save", {
        contract: contract.id,
        period_end,
      })?.message;
    expect(wrong("2027-02-01")).toBe(
      "Dönem sonu 01.03.2026 ile 23.01.2027 arasında olmalı."
    );
    approve(site, pay(site, contract, "2027-01-23"));
    expect(wrong("2027-01-24")).toContain("Yeni dönem 24.01.2027");
  });

  it("tells work taken off apart from deductions too large", () => {
    const { contract, site, wall } = smallJob();
    const line = wall();
    measured(site, contract, line, 10);
    approve(site, pay(site, contract));
    const off = site.add("measurement.measurement", {
      contract: contract.id,
      line: line.id,
      measured_on: "2026-07-10",
    });
    site.call("quantity.save", {
      owner: { type: "construction.measurement", id: off.id },
      lines: [
        {
          description: "Fazla ölçü",
          sheet: "",
          floor: "",
          axis: "",
          count: four(4),
          length: null,
          width: null,
          height: null,
          formula: "",
          is_deduction: true,
        },
      ],
    });
    site.call("measurement.review", { isApproved: true, ids: [off.id] });
    const payment = pay(site, contract, "2026-07-31");
    const said = (): string | undefined =>
      sheet(site, payment).checks.find(({ code }) => code === "payable")?.text;
    expect(said()).toContain("Bu dönem yapılan iş eksi");
  });

  it("names the lines more is made of than is written, and why it stays", () => {
    const { contract, site, wall } = smallJob();
    const terms = () =>
      site.call<{ kept: string | null; over: string[] }>("contract.terms", {
        contract: contract.id,
      });
    expect(terms()).toMatchObject({ kept: null, over: [] });
    const line = wall();
    measured(site, contract, line, 60);
    site.change(LINE, line, { contract_qty: four(10) });
    expect(terms()).toMatchObject({
      kept: "Ataşmanı olan sözleşme silinemez.",
      over: ["1"],
    });
  });

  it("takes a deduction without a reason", () => {
    const { contract, site, wall } = smallJob();
    measured(site, contract, wall(), 10);
    const payment = pay(site, contract);
    expect(
      site.problem("payment.calculate", {
        id: payment.id,
        extras: [{ kind: "other", label: "Yemek", amount: lira(100) }],
      })
    ).toBeUndefined();
    expect(sheet(site, payment).totals.h).toBe(lira(100));
  });
});
