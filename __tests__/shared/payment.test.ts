import {
  baseAmount,
  overMonths,
  pnOf,
} from "@handijitcom/engine-project-and-records";
import { describe, expect, it } from "vitest";

const coefficient = (index_name: string, coef: number) => ({
  symbol: index_name,
  index_name,
  coef,
});

describe("Pn", () => {
  const values: Readonly<Record<string, number>> = {
    "a 2026-01": 100_000_000,
    "a 2026-06": 110_000_000,
    "b 2026-01": 300_000_000,
    "b 2026-06": 400_000_000,
  };
  const find = (index: string, month: string): number | null =>
    values[`${index} ${month}`] ?? null;

  it("is the coefficients' sum over the indices, rounded once", () => {
    // 0,3 × 1,1 + 0,7 × 4/3 = 0,33 + 0,933333… = 1,263333…
    expect(
      pnOf(
        [coefficient("a", 300_000), coefficient("b", 700_000)],
        find,
        "2026-01",
        "2026-06"
      )
    ).toEqual({ pn: 1_263_333 });
  });

  it("names every index it needs and does not have", () => {
    expect(
      pnOf(
        [coefficient("a", 300_000), coefficient("c", 700_000)],
        find,
        "2026-01",
        "2026-07"
      )
    ).toEqual({
      missing: [
        { index_name: "a", month: "2026-07" },
        { index_name: "c", month: "2026-01" },
        { index_name: "c", month: "2026-07" },
      ],
    });
  });
});

it("spreads the advance over the months by their work, to the kuruş", () => {
  expect(overMonths(100, [1, 1, 1])).toEqual([34, 33, 33]);
  // A month that only took back what was measured too much has no part in it.
  expect(overMonths(100, [-50, 200])).toEqual([0, 100]);
  expect(overMonths(100, [0, 0])).toEqual([0, 100]);
});

it("takes a deduction of what its base says, never of a minus", () => {
  const figures = {
    e: -500,
    f: 200,
    work: 1_000,
    escalated: 1_100,
    escalation: 90,
    addition: 40,
  };
  expect(baseAmount("this_payment", figures, 0)).toBe(0);
  expect(baseAmount("vat", figures, 0)).toBe(200);
  expect(baseAmount("addition", figures, 0)).toBe(40);
  // Written at the contract's prices, it goes up as the work did.
  expect(baseAmount("finished_work", figures, 500)).toBe(550);
  expect(baseAmount("finished_work", { ...figures, work: 0 }, 500)).toBe(500);
});
