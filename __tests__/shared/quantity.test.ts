import {
  compareEstimates,
  measuredQty,
  totalQty,
} from "@handijitcom/engine-project-and-records";
import type { Measure } from "@handijitcom/engine-project-and-records";
import { describe, expect, it } from "vitest";

import { four } from "../support/construction";

const measure = (
  count: number | null,
  length: number | null,
  width: number | null,
  height: number | null,
  formula = ""
): Measure => ({
  count: count === null ? null : four(count),
  length: length === null ? null : four(length),
  width: width === null ? null : four(width),
  height: height === null ? null : four(height),
  formula,
  is_deduction: false,
});

describe("a measured line", () => {
  it.each([
    // 4 × 5,20 × 0,30 × 2,75 = 17,16
    [measure(4, 5.2, 0.3, 2.75), 17.16],
    // Only the measures it has.
    [measure(3, null, null, 2.1), 6.3],
    // 1,0001³ = 1,000300030001, rounded once.
    [measure(null, 1.0001, 1.0001, 1.0001), 1.0003],
    // A heading.
    [measure(null, null, null, null), 0],
    // 2 × (6,5 + 4) × 2,8 = 58,8
    [measure(2, 6.5, 4, 2.8, "adet * (boy + en) * yükseklik"), 58.8],
    // 3,14 × 0,6² / 4 = 0,2826
    [measure(null, null, 0.6, null, "3,14 * EN * EN / 4"), 0.2826],
  ])("%j comes to %d", (line, qty) => {
    expect(measuredQty(line)).toEqual({ qty: four(qty) });
  });

  it.each([
    [measure(1, null, null, null, "ADET * ("), /./u],
    [measure(1, null, null, null, "ADET * GENİŞLİK"), /GENİŞLİK/u],
    [measure(1, null, null, null, "ADET * BOY"), /ölçülerden biri boş/u],
    [measure(1, 0, null, null, "ADET / BOY"), /./u],
    [measure(1, 2, null, null, "ADET - BOY"), /düşüm/u],
    [measure(900_000, 900_000, 900_000, 9), /çok büyük/u],
  ])("%j is refused in plain words", (line, reason) => {
    expect(measuredQty(line)).toEqual({
      error: expect.stringMatching(reason) as string,
    });
  });

  it("takes the deductions off the total", () => {
    expect(
      totalQty([
        { qty: four(58.8), is_deduction: false },
        { qty: four(1.89), is_deduction: true },
      ])
    ).toBe(four(56.91));
  });
});

describe("two estimates", () => {
  const line = (code: string, qty: number, price: number) => ({
    code,
    description: `${code} işi`,
    unit: "m²",
    qty: four(qty),
    unit_price: four(price),
    amount: Math.round(qty * price * 100),
  });

  it("are compared by the items' numbers, one that stands twice summed", () => {
    expect(
      compareEstimates(
        [line("A", 10, 5), line("A", 2, 6), line("B", 1, 100)],
        [line("A", 12, 7), line("C", 3, 20)]
      )
    ).toMatchObject([
      {
        code: "A",
        before: { qty: four(12), unitPrice: null, amount: 6_200 },
        after: { qty: four(12), unitPrice: four(7), amount: 8_400 },
        qtyDifference: 0,
        amountDifference: 2_200,
      },
      { code: "B", after: null, amountDifference: -10_000 },
      { code: "C", before: null, qtyDifference: four(3) },
    ]);
  });

  it("are compared in one pass, however many items they have", () => {
    const items = Array.from({ length: 20_000 }, (_, at) =>
      line(`P.${String(at)}`, 1 + (at % 9), 10)
    );
    const before = process.cpuUsage();
    const differences = compareEstimates(items, items.toReversed());
    const { system, user } = process.cpuUsage(before);
    expect(differences).toHaveLength(20_000);
    expect(differences.every(({ qtyDifference }) => qtyDifference === 0)).toBe(
      true
    );
    // Looking every item up among all the others is 800 million comparisons.
    expect((user + system) / 1_000).toBeLessThan(1_000);
  });
});
