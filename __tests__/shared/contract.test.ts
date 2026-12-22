import {
  dayAfter,
  deductionsFor,
  doneAmount,
  lineTotal,
  monthsBetween,
  READY_DEDUCTIONS,
  sharesOf,
  templateFor,
} from "@handijitcom/engine-project-and-records";
import { describe, expect, it } from "vitest";

const UNIT = { kind: "unit_price", amount: 1_000_000_000 };
const LUMP = { kind: "lump_sum", amount: 1_000_000_000 };
const line = (more: object) => ({
  is_addition: false,
  unit_price: 0,
  weight: 0,
  contract_qty: 0,
  ...more,
});

describe("what is made of a line", () => {
  it("is a quantity at its price", () => {
    // 12,5 m³ × 3.925,80 = 49.072,50
    expect(doneAmount(UNIT, line({ unit_price: 39_258_000 }), 125_000)).toBe(
      4_907_250
    );
  });

  it("is a percent of a lump sum's share", () => {
    // S06: %40 × %50 + %35 × %20 = %27 of 10.000.000,00
    const made = (weight: number, done: number): number =>
      doneAmount(LUMP, line({ weight }), done);
    expect(made(400_000, 500_000) + made(350_000, 200_000)).toBe(270_000_000);
    // One kuruş of a contract, half of it: rounded away from zero.
    expect(
      doneAmount({ ...LUMP, amount: 1 }, line({ weight: 1_000_000 }), 500_000)
    ).toBe(1);
  });

  it("is a quantity for a lump sum's addition too", () => {
    expect(
      lineTotal(
        LUMP,
        line({ is_addition: true, contract_qty: 20_000, unit_price: 50_000 })
      )
    ).toBe(1_000);
    expect(lineTotal(LUMP, line({ weight: 350_000 }))).toBe(350_000_000);
  });
});

it("shares a total out to exactly one", () => {
  expect(sharesOf([100, 100, 100])).toEqual([333_334, 333_333, 333_333]);
  expect(sharesOf([0, 0])).toEqual([0, 0]);
});

it("counts days and months over a year's end", () => {
  expect(dayAfter("2026-12-30", 3)).toBe("2027-01-02");
  expect(monthsBetween("2026-11-20", "2027-01-05")).toEqual([
    "2026-11",
    "2026-12",
    "2027-01",
  ]);
  expect(monthsBetween("2027-01-05", "2026-11-20")).toEqual([]);
});

describe("the deductions a contract is offered", () => {
  const contract = {
    kind: "unit_price",
    is_public: true,
    announced_on: "2025-09-01",
    signed_on: "2026-03-01",
    site_handover_on: null,
    due_on: "2026-11-30",
    amount: 100_000_000,
    vat_rate: 2_000,
    price_escalation: false,
  };
  const kinds = (more: object): readonly string[] => {
    const asked = { ...contract, ...more };
    return deductionsFor(asked, READY_DEDUCTIONS[templateFor(asked)]).map(
      ({ kind }) => kind
    );
  };

  it("go by the day the tender was announced", () => {
    expect(templateFor(contract)).toBe("public_2025");
    expect(templateFor({ ...contract, announced_on: null })).toBe(
      "public_2025"
    );
    expect(templateFor({ ...contract, announced_on: "2025-08-31" })).toBe(
      "public_old"
    );
    expect(templateFor({ ...contract, is_public: false })).toBe("private");
    const rate = (set: keyof typeof READY_DEDUCTIONS) =>
      READY_DEDUCTIONS[set].find(({ kind }) => kind === "final_account")?.rate;
    expect([rate("public_2025"), rate("public_old")]).toEqual([30_000, 50_000]);
  });

  it("are those the contract has a reason for", () => {
    expect(kinds({})).toEqual([
      "stamp_tax",
      "vat_withholding",
      "final_account",
      "addition_bond",
    ]);
    // The work goes over a year's end: income tax is kept back.
    expect(
      kinds({ kind: "lump_sum", due_on: "2027-01-10", price_escalation: true })
    ).toEqual([
      "stamp_tax",
      "income_tax",
      "vat_withholding",
      "acceptance",
      "escalation_bond",
      "addition_bond",
    ]);
    expect(kinds({ due_on: null, site_handover_on: "2026-04-01" })).toContain(
      "income_tax"
    );
  });

  it("keep a private client's VAT back from 5.000.000 TL, VAT included", () => {
    // 4.166.666,66 × 1,20 = 4.999.999,99; a kuruş more is over the limit.
    const at = (amount: number) => kinds({ is_public: false, amount });
    expect(at(416_666_666)).toEqual([]);
    expect(at(416_666_667)).toEqual(["vat_withholding"]);
  });
});
