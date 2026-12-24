import { moduleTables } from "@handijitcom/engine-kit/sqlite";
import {
  auditSampleRemoval,
  dataTables,
} from "@handijitcom/engine-kit/testing";
import {
  CONSTRUCTION_MIGRATION_CHAIN,
  CONSTRUCTION_SAMPLE,
} from "@handijitcom/engine-project-and-records/sqlite";
import { ALL_RECORDS } from "@handijitcom/engine-project-and-records";
import { describe, expect, it } from "vitest";

import { four, openSite } from "../support/construction";
import type { Row, Site } from "../support/construction";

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
    expect(site.list("pricebook.index-value").total).toBe(36);
    // 510,30 + 88,50 + 281,25 + 98,28 = 978,33; %25 is 244,58.
    expect(site.list("pricebook.new-price").rows).toMatchObject([
      { code: "YBF-01", unit_price: four(1_222.91) },
      { code: "YBF-02", unit_price: four(1_840) },
    ]);
    // From the tender month to the last month over before the day it is loaded.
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
      { revision: 1, status: "transferred", line_count: 40 },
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

  it("has the school's contract and its two subcontracts", () => {
    const site = open();
    site.call("sample.load");
    const { rows } = site.list("contract.contract");
    expect(rows).toMatchObject([
      { kind: "lump_sum", amount: 185_000_000, line_total: 185_000_000 },
      { role: "subcontract", line_count: 3 },
      {
        role: "main",
        line_count: 40,
        signed_on: "2026-05-01",
        due_on: "2027-10-31",
        base_index_month: "03.2026",
      },
    ]);
    for (const { amount, id, kind, line_total } of rows) {
      expect(line_total).toBe(amount);
      const taken = site.list("contract.deduction", {
        filters: { contract: [id] },
      }).rows;
      // The electric works' first payment, which confirms its rates, is the user's to make.
      expect(new Set(taken.map(({ is_confirmed }) => is_confirmed))).toEqual(
        new Set([kind === "unit_price"])
      );
    }
    const { schedule } = site.call<{
      schedule: { planned_amount: number }[];
    }>("contract.terms", { contract: rows[2]?.id });
    expect(schedule).toHaveLength(18);
    expect(
      schedule.reduce((sum, { planned_amount }) => sum + planned_amount, 0)
    ).toBe(rows[2]?.["amount"]);
  });

  it("has the site's measurements, the ledger out of the approved ones", () => {
    const site = open();
    site.call("sample.load");
    const total = (status: string): number =>
      site.list("measurement.measurement", { filters: { status: [status] } })
        .total;
    expect(["approved", "in_review", "returned", "entered"].map(total)).toEqual(
      [39, 3, 1, 2]
    );
    const { rows } = site.list("contract.contract");
    const madeOf = (contract: Row | undefined, code: string): unknown =>
      site
        .call<{ code: string; cum: number }[]>("ledger.build", {
          contract: contract?.id,
          until: "2026-12-23",
        })
        .find((line) => line.code === code)?.cum;
    // 44 × 12 × 1,80 + 44 × 8 × 1,80
    expect(madeOf(rows[2], "ÖR.01.002")).toBe(four(1_584));
    // Two floors of 186 × 3 − 18 × 0,90 × 2,10, the subcontractor's as much.
    expect(madeOf(rows[2], "ÖR.03.001")).toBe(four(1_047.96));
    expect(madeOf(rows[1], "ÖR.03.001")).toBe(four(1_047.96));
    // The furthest percent counts.
    expect(madeOf(rows[0], "1")).toBe(four(85));
  });

  it("has the contracts' payments, the last of the school's waiting for its approval", () => {
    const site = open();
    site.call("sample.load");
    const { rows } = site.list("contract.contract");
    const statesOf = (contract: Row | undefined): unknown[] =>
      site
        .list("payment.payment", { filters: { contract: [contract?.id] } })
        .rows.map(({ no, status }) => [no, status]);
    expect(statesOf(rows[2])).toEqual([
      [4, "calculated"],
      [3, "approved"],
      [2, "approved"],
      [1, "approved"],
    ]);
    expect(statesOf(rows[1])).toEqual([[1, "approved"]]);
    expect(statesOf(rows[0])).toEqual([]);
    const [last] = site.list("payment.payment", {
      filters: { status: ["calculated"] },
    }).rows;
    const { checks } = site.call<{ checks: { level: string }[] }>(
      "payment.sheet",
      { id: last?.id }
    );
    expect(checks.filter(({ level }) => level === "error")).toEqual([]);
  });

  it("leaves the file as it was before it", () => {
    const site = open();
    site.call("shell.day.start");
    const before = rowsOf(site);
    site.call("sample.load");
    site.call("sample.clear");
    expect(rowsOf(site)).toEqual(before);
  });

  it("is copied record by record, or refused in a sentence", () => {
    const site = open();
    site.call("sample.load");
    let copied = 0;
    for (const { channel, fields } of ALL_RECORDS) {
      if (channel === undefined) continue;
      for (const row of site.list(channel, { limit: 30 }).rows) {
        const values = Object.fromEntries(
          Object.entries(fields)
            .filter(([, { readOnly }]) => readOnly !== true)
            .map(([name]) => [name, row[name]])
        );
        const problem = site.problem(`${channel}:save`, values);
        // The answer of a constraint of the file is no sentence.
        expect(problem?.message ?? "").not.toMatch(/constraint|SQL/iu);
        copied += 1;
      }
    }
    expect(copied).toBeGreaterThan(100);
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
        // An item the business used stays without the sample's own estimates and contracts.
        apart: [
          "construction_estimate_line.item_id",
          "construction_contract_line.item_id",
        ],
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

  it("keeps the contract a subcontract of the business hangs on, whole", () => {
    const site = open();
    site.call("sample.load");
    const main = site
      .list("contract.contract", { filters: { role: ["main"] } })
      .rows.at(0) as Row;
    const ofMain = { filters: { contract: [main.id] } };
    const taken = site.list("contract.deduction", ofMain).total;
    expect(taken).toBeGreaterThan(5);
    const own = site.contract({
      name: "Boya işleri",
      role: "subcontract",
      parent: main.id,
      contractor: site.firm("Renk Boya", "subcontractor").id,
      is_public: false,
    });
    expect(
      auditSampleRemoval({
        data: site.engine().data,
        registry: moduleTables(CONSTRUCTION_MIGRATION_CHAIN),
        clear: () => site.call("sample.clear"),
        holders: ["construction_price_list"],
        apart: [
          "construction_estimate_line.item_id",
          // The sample's own subcontracts go.
          "construction_contract.parent_contract_id",
          "construction_contract_line.parent_line_id",
        ],
      })
    ).toEqual([]);
    expect(site.list("contract.contract").rows).toMatchObject([
      { id: own.id },
      // The walls' subcontract is named by the contract's own measurements.
      { name: "Duvar ve sıva işleri", line_count: 3 },
      { id: main.id, line_count: 40, amount: main["amount"] },
    ]);
    expect(
      site.list("measurement.measurement", {
        filters: { contract: [main.id] },
      }).total
    ).toBe(40);
    expect(site.list("contract.deduction", ofMain).total).toBe(taken);
  });
});
