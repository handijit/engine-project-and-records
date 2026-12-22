import type { SampleScript } from "@handijitcom/engine-kit/sqlite";

import { SAMPLE_ITEMS, SAMPLE_RATES } from "./sample-items";

/** A price in lira, in ten-thousandths. */
const price4 = (lira: number): number => Math.round(lira * 10_000);
const qty4 = price4;

/** The four indices of the sample's price escalation, each with its first value and its growth. */
const INDICES = [
  ["Örnek işçilik endeksi", 3_120.45, 1.021],
  ["Örnek çimento endeksi", 4_215.18, 1.014],
  ["Örnek demir ve çelik endeksi", 3_874.9, 1.009],
  ["Örnek akaryakıt endeksi", 5_102.77, 1.017],
] as const;

/** The month `back` months before a day's, as it is typed. */
const monthBefore = (today: string, back: number): string => {
  const count = Number(today.slice(0, 4)) * 12 + Number(today.slice(5, 7)) - 1;
  const month = count - back;
  return `${String((month % 12) + 1).padStart(2, "0")}.${String(Math.floor(month / 12))}`;
};

/**
 * The sample (engine document section 10): a price list of a school's works with its rates, two
 * new unit prices and six months of indices. Every price and every index in it is made up.
 */
const CONSTRUCTION_SAMPLE: SampleScript = (call, { today }) => {
  const save = (record: string, values: object): string =>
    (call(`pricebook.${record}:save`, values) as { row: { id: string } }).row
      .id;
  const list = save("price-list", {
    source: "Örnek Kurum",
    year: Number(today.slice(0, 4)),
    kind: "official",
  });
  const ids = new Map<string, string>();
  for (const [code, description, unit, price, kind] of [
    ...SAMPLE_ITEMS.map((item) => [...item, "item"] as const),
    ...SAMPLE_RATES,
  ])
    ids.set(
      code,
      save("item", {
        price_list: list,
        code,
        description,
        unit,
        unit_price: price4(price),
        kind,
      })
    );
  const line = (code: string, qty: number) => ({
    item: ids.get(code),
    qty: qty4(qty),
  });
  save("new-price", {
    code: "YBF-01",
    description: "Engelli rampasına kaymaz yüzeyli seramik kaplama yapılması",
    unit: "m²",
    overhead_rate: 2_500,
    lines: [
      line("ÖR.M.05", 1.05),
      line("ÖR.M.06", 6),
      line("ÖR.İ.01", 0.9),
      line("ÖR.İ.02", 0.45),
    ],
  });
  save("new-price", {
    code: "YBF-02",
    description: "Spor salonu duvarına darbe emici panel kaplanması",
    unit: "m²",
    overhead_rate: 0,
    unit_price: price4(1_840),
  });
  for (const [index_name, first, growth] of INDICES)
    for (let back = 6; back >= 1; back -= 1)
      save("index-value", {
        index_name,
        month: monthBefore(today, back),
        value: Math.round(first * growth ** (6 - back) * 1_000_000),
      });
};

export { CONSTRUCTION_SAMPLE };
