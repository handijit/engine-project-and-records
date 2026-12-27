// "Sil" and an import taken back ask the same questions of a record (`canRemove`), once for each
// row of the file: each question is answered by an index, however many papers there are.
import { expect, it, vi } from "vitest";

import { four, openSite } from "../support/construction";
import type { Site } from "../support/construction";

/** One of every record that is removed, none of them used by another that stays. */
const recordsOf = (site: Site) => {
  const list = site.priceList();
  const used = site.item(list, "D.1", 100);
  const contract = site.contract();
  const line = site.add("contract.line", {
    contract: contract.id,
    group_name: "Duvar işleri",
    code: "D.1",
    description: "Tuğla duvar",
    unit: "m²",
    contract_qty: four(50),
    unit_price: four(100),
  });
  const estimate = site.add("estimate.estimate", {
    name: "Okul",
    price_list: list.id,
  });
  return [
    [
      "measurement.measurement",
      site.add("measurement.measurement", {
        contract: contract.id,
        line: line.id,
        measured_on: "2026-04-01",
        qty: four(1),
      }),
    ],
    ["contract.line", line],
    ["contract.contract", contract],
    ["party.account", site.firm("Demir A.Ş.")],
    [
      "estimate.line",
      site.add("estimate.line", {
        estimate: estimate.id,
        group_name: "Duvar işleri",
        code: "D.1",
        qty: four(1),
      }),
    ],
    ["estimate.estimate", estimate],
    ["pricebook.item", used],
    ["pricebook.price-list", list],
    [
      "pricebook.index-value",
      site.add("pricebook.index-value", {
        index_name: "Yİ-ÜFE",
        month: "11.2026",
        value: 4_215_180_000,
      }),
    ],
  ] as const;
};

/** A search by nothing but a kind or a status reads a good part of the table: a scan by another name. */
const isWide = (detail: string): boolean => {
  const asked = [...detail.matchAll(/([\w<>]+)=\?/gu)].map(
    ([, name]) => name as string
  );
  return (
    detail.startsWith("SEARCH") &&
    asked.length > 0 &&
    asked.every((name) => /(?:^|_)(?:type|kind|status|state)$/u.test(name))
  );
};

it("finds what uses a record by an index, however many papers there are", () => {
  const site = openSite();
  const records = recordsOf(site);
  const { db } = site.engine().data;
  const asked = new Set<string>();
  const { prepare } = db;
  const watch = vi.spyOn(db, "prepare").mockImplementation((sql) => {
    if (/^\s*(?:SELECT|WITH)\b/u.test(sql)) asked.add(sql);
    return prepare.call(db, sql);
  });
  for (const [channel, row] of records)
    expect(site.remove(channel, row)).toBeUndefined();
  watch.mockRestore();
  expect(asked.size).toBeGreaterThan(20);
  const read = [...asked].flatMap((sql) =>
    (
      db.prepare(`EXPLAIN QUERY PLAN ${sql}`).all() as { detail: string }[]
    ).flatMap(({ detail }) =>
      isWide(detail) ||
      (detail.startsWith("SCAN") && !detail.includes("VIRTUAL TABLE"))
        ? [detail.split(" ")[1] as string]
        : []
    )
  );
  // Read whole: the links between persons and the estimates (an office has a few thousand at most),
  // the journal's last row alone, the names of the tables and a list already in memory.
  expect([...new Set(read)].toSorted()).toEqual([
    "(subquery-9)",
    "construction_estimate",
    "data_journal",
    "party_contact_link",
    "sqlite_schema",
  ]);
  // The estimates are read by their price list alone, never by their number.
  expect(
    [...asked].filter((sql) =>
      /construction_estimate\s+WHERE code =/u.test(sql)
    )
  ).toEqual([]);
});
