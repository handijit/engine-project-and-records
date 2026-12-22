import {
  analysisPrice,
  monthText,
  omit,
  plainWord,
  readMonth,
} from "@handijitcom/engine-project-and-records";
import { describe, expect, it } from "vitest";

describe("a month", () => {
  it.each([
    ["11.2026", "2026-11"],
    ["1/2026", "2026-01"],
    ["2026-11", "2026-11"],
    ["2026-11-01", "2026-11"],
    ["2026-11-01T00:00:00.000Z", "2026-11"],
    ["01.11.2026", "2026-11"],
    ["Ağustos 2026", "2026-08"],
    [" ŞUBAT  2026 ", "2026-02"],
    ["13.2026", null],
    ["2026-00", null],
    ["Kasim ayı", null],
    ["Mayo 2026", null],
    ["", null],
  ])("reads %j as %j", (text, month) => {
    expect(readMonth(text)).toBe(month);
  });

  it("is written as people write it", () => {
    expect(monthText("2026-11")).toBe("11.2026");
  });
});

describe("an analysis", () => {
  it("adds rounded lines and rounds the overhead once", () => {
    expect(
      analysisPrice(
        [
          { qty: 10_500, price: 4_863_350 },
          { qty: 3_330, price: 3_125_000 },
        ],
        2_500
      )
    ).toEqual({
      amounts: [51_065, 10_406],
      subtotal: 61_471,
      overhead: 15_368,
      unitPrice: 7_683_900,
    });
  });

  it("is nothing without a line", () => {
    expect(analysisPrice([], 2_500).unitPrice).toBe(0);
  });
});

it("reads a raised sign as its digit", () => {
  expect(["m²", " m³ ", "kg"].map(plainWord)).toEqual(["m2", "m3", "kg"]);
});

it("leaves keys out of an object", () => {
  expect(omit({ a: 1, b: 2 }, "a")).toEqual({ b: 2 });
});
