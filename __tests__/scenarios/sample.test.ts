import { moduleTables } from "@handijitcom/engine-kit/sqlite";
import {
  auditSampleRemoval,
  dataTables,
} from "@handijitcom/engine-kit/testing";
import {
  CONSTRUCTION_MIGRATION_CHAIN,
  CONSTRUCTION_SAMPLE,
} from "@handijitcom/engine-project-and-records/sqlite";
import { describe, expect, it } from "vitest";

import { four, openSite } from "../support/construction";
import type { Site } from "../support/construction";

const open = (): Site => openSite({ sector: { sample: CONSTRUCTION_SAMPLE } });
/** Every row of the file but the journal's and the undo's own. */
const rowsOf = (site: Site): Readonly<Record<string, unknown[]>> => {
  const { db } = site.engine().data;
  return Object.fromEntries(
    dataTables(db)
      .filter((table) => !/^data_(journal|undo|sample)/u.test(table))
      .map((table) => [table, db.prepare(`SELECT * FROM ${table}`).all()])
  );
};

describe("the sample (engine document section 10)", { timeout: 60_000 }, () => {
  it("fills the price book", () => {
    const site = open();
    expect(site.call("sample.load")).toEqual({
      rows: expect.any(Number) as number,
    });
    expect(site.list("pricebook.item").total).toBe(62);
    expect(site.list("pricebook.index-value").total).toBe(24);
    // 510,30 + 88,50 + 281,25 + 98,28 = 978,33; %25 is 244,58.
    expect(site.list("pricebook.new-price").rows).toMatchObject([
      { code: "YBF-01", unit_price: four(1_222.91) },
      { code: "YBF-02", unit_price: four(1_840) },
    ]);
    // The six months before the day it is loaded.
    expect(site.list("pricebook.index-value", { limit: 1 }).rows).toMatchObject(
      [{ month: "11.2026" }]
    );
  });

  it("has an estimate with a revision, its quantities out of its measures", () => {
    const site = open();
    site.call("sample.load");
    const { rows } = site.list("estimate.estimate");
    expect(rows).toMatchObject([
      { revision: 2, status: "draft", line_count: 41 },
      { revision: 1, status: "final", line_count: 40 },
    ]);
    const { lines } = site.call<{ lines: { code: string; qty: number }[] }>(
      "estimate.sheet",
      { estimate: rows[0]?.id }
    );
    // 453,60 + 26,112 + 49,152 + 340,20 − 8,64 = 860,424
    expect(lines.find(({ code }) => code === "ÖR.02.002")?.qty).toBe(
      four(860.424)
    );
  });

  it("leaves the file as it was before it", () => {
    const site = open();
    site.call("shell.day.start");
    const before = rowsOf(site);
    site.call("sample.load");
    site.call("sample.clear");
    expect(rowsOf(site)).toEqual(before);
  });

  it("keeps what the business built on it", () => {
    const site = open();
    site.call("sample.load");
    const rate = site
      .list("pricebook.item", { filters: { kind: ["labour"] } })
      .rows.find(({ code }) => code === "ÖR.İ.02");
    const own = site.add("pricebook.new-price", {
      code: "KENDİ-1",
      description: "Moloz taşınması",
      unit: "m³",
      overhead_rate: 0,
      lines: [{ item: rate?.id, qty: four(2) }],
    });
    expect(
      auditSampleRemoval({
        data: site.engine().data,
        registry: moduleTables(CONSTRUCTION_MIGRATION_CHAIN),
        clear: () => site.call("sample.clear"),
        // A list stands without the items of the sample nobody used.
        holders: ["construction_price_list"],
        // A rate the business used stays without the sample's analysis.
        apart: ["construction_analysis_line.component_item_id"],
      })
    ).toEqual([]);
    expect(site.get("pricebook.new-price", own.id)).toMatchObject({
      unit_price: four(436.8),
      lines: [{ item: rate?.id }],
    });
    expect(site.list("pricebook.item").rows.map(({ code }) => code)).toEqual([
      "KENDİ-1",
      "ÖR.İ.02",
    ]);
  });

  it("keeps an estimate of the business that uses the sample's items", () => {
    const site = open();
    site.call("sample.load");
    const [list] = site.list("pricebook.price-list").rows;
    const own = site.add("estimate.estimate", {
      name: "Kendi keşfim",
      price_list: list?.id,
    });
    const line = site.add("estimate.line", {
      estimate: own.id,
      group_name: "Duvar",
      code: "ÖR.02.002",
    });
    site.call("quantity.save", {
      owner: { type: "construction.estimate_line", id: line.id },
      lines: [{ count: four(2), length: four(3) }],
    });
    expect(
      auditSampleRemoval({
        data: site.engine().data,
        registry: moduleTables(CONSTRUCTION_MIGRATION_CHAIN),
        clear: () => site.call("sample.clear"),
        holders: ["construction_price_list"],
        // An item the business used stays without the sample's own estimates.
        apart: ["construction_estimate_line.item_id"],
      })
    ).toEqual([]);
    expect(site.list("estimate.estimate").rows).toMatchObject([
      { id: own.id, line_count: 1 },
    ]);
    expect(site.get("estimate.line", line.id)).toMatchObject({
      code: "ÖR.02.002",
      qty: four(6),
      measure_count: 1,
    });
  });
});
