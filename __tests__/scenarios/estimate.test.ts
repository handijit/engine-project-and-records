import { describe, expect, it } from "vitest";

import { four, openSite } from "../support/construction";
import type { Row, Site, Values } from "../support/construction";

const LINE = "construction.estimate_line";
const MEASURE = {
  description: "",
  sheet: "",
  floor: "",
  axis: "",
  count: null,
  length: null,
  width: null,
  height: null,
  formula: "",
  is_deduction: false,
};

/** An estimate over a list of the firm's own with two items. */
const openEstimate = () => {
  const site = openSite();
  site.call("shell.day.start");
  const list = site.priceList();
  const wall = site.item(list, "D.1", 100);
  const plaster = site.item(list, "S.1", 40.5);
  const estimate = site.add("estimate.estimate", {
    name: "Okul binası",
    price_list: list.id,
  });
  return { ...site, wall, plaster, prices: list, estimate };
};
const line = (site: Site, estimate: Row | string, values: Values): Row =>
  site.add("estimate.line", {
    estimate: typeof estimate === "string" ? estimate : estimate.id,
    group_name: "Duvar işleri",
    ...values,
  });
const refused = (site: Site, estimate: Row, values: Values) =>
  site.problem("estimate.line:save", {
    estimate: estimate.id,
    group_name: "Duvar işleri",
    ...values,
  });
const measure = (id: string, lines: readonly Values[]) => ({
  owner: { type: LINE, id },
  lines: lines.map((each) => ({ ...MEASURE, ...each })),
});
type Sheet = {
  lines: (Row & { amount: number })[];
  groups: { name: string; total: number }[];
  total: number;
};

describe("an estimate", () => {
  it("prices what is written by the item's number", () => {
    const site = openEstimate();
    const { estimate } = site;
    expect(estimate).toMatchObject({
      code: "KŞF-000001",
      reference: "KŞF-000001 R1",
      status: "draft",
      total: 0,
    });
    line(site, estimate, { code: "d.1", qty: four(12.5) });
    // The group as its list writes it; the item picked from the list.
    line(site, estimate, {
      group_name: "duvar İŞLERİ",
      item: site.plaster.id,
      qty: four(3.333),
    });
    line(site, estimate, { group_name: "Boya", code: "S.1" });
    // 12,5 × 100 = 1.250,00; 3,333 × 40,50 = 134,9865 → 134,99
    expect(
      site.call<Sheet>("estimate.sheet", { estimate: estimate.id })
    ).toMatchObject({
      lines: [
        { code: "D.1", amount: 125_000 },
        { code: "S.1", group_name: "Duvar işleri", amount: 13_499 },
        { code: "S.1", group_name: "Boya", qty: 0, amount: 0 },
      ],
      groups: [
        { name: "Duvar işleri", total: 138_499 },
        { name: "Boya", total: 0 },
      ],
      total: 138_499,
    });
    expect(site.list("estimate.estimate").rows).toMatchObject([
      { total: 138_499, line_count: 3 },
    ]);
    expect(site.call("shell.search", { text: "okul" })).toMatchObject([
      { kind: "estimate", title: "KŞF-000001, 1. revizyon" },
    ]);
  });

  it("refuses an item it cannot find, tell apart or has already", () => {
    const site = openEstimate();
    const { estimate } = site;
    expect(refused(site, estimate, { code: "YOK" })).toMatchObject({
      code: "INVALID",
      fields: [{ field: "code" }],
    });
    expect(refused(site, estimate, {})).toMatchObject({ code: "INVALID" });
    const wall = line(site, estimate, { code: "D.1" });
    expect(refused(site, estimate, { code: "D.1" })).toMatchObject({
      code: "CONFLICT",
    });
    const plaster = line(site, estimate, { code: "S.1" });
    expect(
      site.changeProblem("estimate.line", plaster, { code: "D.1" })
    ).toMatchObject({ code: "CONFLICT" });
    const other = site.add("estimate.estimate", { name: "Listesiz" });
    expect(
      site.changeProblem("estimate.line", wall, { estimate: other.id })
    ).toMatchObject({ code: "INVALID" });
    expect(refused(site, other, { code: "YOK" })).toMatchObject({
      message:
        "Bu poz no hiçbir listede yok; kendi işinizse tanımını da yazın.",
    });
    expect(line(site, other, { code: "D.1" })).toMatchObject({
      item: site.wall.id,
    });
    site.item(site.priceList({ source: "Öteki Kurum" }), "S.1", 9);
    expect(refused(site, other, { code: "S.1" })).toMatchObject({
      message: expect.stringContaining("birden çok listede") as string,
    });
  });

  it("follows a change of its item and of its quantity", () => {
    const site = openEstimate();
    const { estimate, plaster } = site;
    const row = line(site, estimate, { code: "D.1", qty: four(2) });
    // The price stays that of the day it was written.
    site.change("pricebook.item", site.wall, { unit_price: four(500) });
    expect(site.change("estimate.line", row, { qty: four(3) })).toMatchObject({
      unit_price: four(100),
      amount: 30_000,
    });
    expect(site.change("estimate.line", row, { code: "S.1" })).toMatchObject({
      item: plaster.id,
      amount: 12_150,
    });
    expect(
      site.change("estimate.line", row, { item: site.wall.id })
    ).toMatchObject({ code: "D.1", amount: 150_000 });
  });

  it("keeps what an estimate uses, and its list", () => {
    const site = openEstimate();
    const { estimate, prices, wall } = site;
    expect(site.remove("pricebook.price-list", prices)).toBe("CONFLICT");
    line(site, estimate, { code: "D.1" });
    const own = site.add("pricebook.new-price", {
      code: "YBF-1",
      description: "Panel",
      unit: "m²",
      unit_price: four(10),
    });
    line(site, estimate, { code: "YBF-1" });
    expect(site.remove("pricebook.item", wall)).toBe("CONFLICT");
    expect(site.remove("pricebook.new-price", own)).toBe("CONFLICT");
    expect(
      site.changeProblem("estimate.estimate", estimate, { price_list: null })
    ).toMatchObject({ fields: [{ field: "price_list" }] });
    expect(
      site.change("estimate.estimate", estimate, { name: "Lise" })
    ).toMatchObject({ name: "Lise" });
    expect(site.remove("estimate.estimate", estimate)).toBeUndefined();
    expect(site.remove("pricebook.item", wall)).toBeUndefined();
  });
});

describe("an estimate that became a contract", () => {
  it("is only read, and stays", () => {
    const site = openEstimate();
    const { estimate } = site;
    const wall = line(site, estimate, { code: "D.1", qty: four(1) });
    site
      .engine()
      .data.db.prepare(
        "UPDATE construction_estimate SET status = ? WHERE id = ?"
      )
      .run("transferred", estimate.id);
    expect(refused(site, estimate, { code: "S.1" })).toMatchObject({
      code: "WRONG_STATUS",
      message: expect.stringContaining("Sözleşmeye aktarılan") as string,
    });
    expect(
      site.problem("quantity.save", measure(wall.id, [{ count: four(3) }]))
    ).toMatchObject({ code: "WRONG_STATUS" });
    expect(site.remove("estimate.estimate", estimate)).toBe("WRONG_STATUS");
    expect(site.get("estimate.line", wall.id)).toMatchObject({ qty: four(1) });
  });
});

describe("a take-off", () => {
  it("writes the quantity of its line, deductions off", () => {
    const site = openEstimate();
    const row = line(site, site.estimate, { code: "D.1", qty: four(1) });
    const sheet = measure(row.id, [
      { description: "Zemin kat" },
      // 2 × 6,50 × 2,80 = 36,40
      {
        description: "Dış duvar",
        axis: "A-1/5",
        count: four(2),
        length: four(6.5),
        height: four(2.8),
      },
      // 3 × 0,90 × 2,10 = 5,67
      {
        description: "Kapı",
        formula: "ADET * EN * YÜKSEKLİK",
        count: four(3),
        width: four(0.9),
        height: four(2.1),
        is_deduction: true,
      },
    ]);
    expect(site.call("quantity.save", sheet)).toEqual({ qty: four(30.73) });
    expect(site.get("estimate.line", row.id)).toMatchObject({
      qty: four(30.73),
      amount: 307_300,
      measure_count: 3,
    });
    expect(site.call("quantity.get", sheet.owner)).toMatchObject([
      { qty: 0 },
      { axis: "A-1/5", qty: four(36.4), is_deduction: false },
      { qty: four(5.67), is_deduction: true },
    ]);
    expect(
      site.changeProblem("estimate.line", row, { qty: four(9) })
    ).toMatchObject({ fields: [{ field: "qty" }] });
    // Without its measures the quantity is written by hand again.
    site.call("quantity.save", measure(row.id, []));
    expect(site.change("estimate.line", row, { qty: four(9) })).toMatchObject({
      amount: 90_000,
      measure_count: 0,
    });
  });

  it("is refused with the line and the cell that are wrong, and nothing is written", () => {
    const site = openEstimate();
    const row = line(site, site.estimate, { code: "D.1", qty: four(1) });
    expect(
      site.problem(
        "quantity.save",
        measure(row.id, [
          { count: four(2) },
          { formula: "ADET * YOK" },
          { count: four(900_000), length: four(900_000), width: four(900_000) },
        ])
      )
    ).toMatchObject({
      code: "INVALID",
      fields: [{ field: "lines.1.formula" }, { field: "lines.2.count" }],
    });
    expect(
      site.problem(
        "quantity.save",
        measure(row.id, [{ count: four(2), is_deduction: true }])
      )
    ).toMatchObject({ code: "INVALID" });
    expect(site.get("estimate.line", row.id)).toMatchObject({ qty: four(1) });
    expect(site.refusal("quantity.save", measure("yok", []))).toBe("NOT_FOUND");
    expect(
      site.refusal("quantity.save", {
        owner: { type: "construction.measurement", id: "yok" },
        lines: [],
      })
    ).toBe("NOT_FOUND");
  });
});

describe("a revision", () => {
  it("copies the lines with their take-offs and closes the one before", () => {
    const site = openEstimate();
    const { estimate } = site;
    const row = line(site, estimate, { code: "D.1" });
    const sheet = measure(row.id, [{ count: four(4) }]);
    site.call("quantity.save", sheet);
    const { id } = site.call<{ id: string }>("estimate.revise", {
      estimate: estimate.id,
    });
    expect(site.get("estimate.estimate", id)).toMatchObject({
      reference: "KŞF-000001 R2",
      status: "draft",
      total: 40_000,
    });
    expect(site.get("estimate.estimate", estimate.id)).toMatchObject({
      status: "final",
    });
    expect(
      site.call("estimate.revisions", { estimate: estimate.id })
    ).toMatchObject([{ revision: 2 }, { revision: 1 }]);
    const [copied] = site.call<Sheet>("estimate.sheet", { estimate: id }).lines;
    expect(copied).toMatchObject({ measure_count: 1 });
    // The old one is read only, whatever is asked of it.
    for (const refusal of [
      refused(site, estimate, { code: "S.1" })?.code,
      site.unchanged("estimate.estimate", estimate, { name: "Başka" }),
      site.refusal("quantity.save", sheet),
      site.remove("estimate.line", row),
      site.remove("estimate.estimate", estimate),
      site.refusal("estimate.revise", { estimate: estimate.id }),
    ])
      expect(refusal).toBe("WRONG_STATUS");
    // Changing the copy leaves the original as it was.
    site.call(
      "quantity.save",
      measure((copied as Row).id, [{ count: four(5) }])
    );
    expect(site.get("estimate.estimate", estimate.id)).toMatchObject({
      total: 40_000,
    });
    expect(
      site.call("estimate.compare", { before: estimate.id, after: id })
    ).toMatchObject([
      { code: "D.1", qtyDifference: four(1), amountDifference: 10_000 },
    ]);
  });

  it("that is removed leaves the one before to be worked on, and comes back", () => {
    const site = openEstimate();
    const { estimate } = site;
    const { id } = site.call<{ id: string }>("estimate.revise", {
      estimate: estimate.id,
    });
    const second = site.get("estimate.estimate", id);
    const removed = site.call<{ version: number }>("estimate.estimate:remove", {
      id,
      version: second.version,
    });
    expect(site.get("estimate.estimate", estimate.id)).toMatchObject({
      status: "draft",
    });
    site.call("estimate.estimate:restore", { id, version: removed.version });
    expect(site.get("estimate.estimate", estimate.id)).toMatchObject({
      status: "final",
    });
    const again = site.call<{ version: number }>("estimate.estimate:remove", {
      id,
      version: site.get("estimate.estimate", id).version,
    });
    site.call("estimate.revise", { estimate: estimate.id });
    expect(
      site.refusal("estimate.estimate:restore", { id, version: again.version })
    ).toBe("CONFLICT");
  });

  it("of the first estimate comes back as it was", () => {
    const site = openEstimate();
    const { id, version } = site.estimate;
    const removed = site.call<{ version: number }>("estimate.estimate:remove", {
      id,
      version,
    });
    site.call("estimate.estimate:restore", { id, version: removed.version });
    expect(site.get("estimate.estimate", id)).toMatchObject({
      revision: 1,
      status: "draft",
    });
  });

  it("does not come back without the one before it", () => {
    const site = openEstimate();
    const { estimate } = site;
    const { id } = site.call<{ id: string }>("estimate.revise", {
      estimate: estimate.id,
    });
    const { version } = site.call<{ version: number }>(
      "estimate.estimate:remove",
      { id, version: site.get("estimate.estimate", id).version }
    );
    expect(site.remove("estimate.estimate", estimate)).toBeUndefined();
    expect(
      site.problem("estimate.estimate:restore", { id, version })
    ).toMatchObject({
      code: "CONFLICT",
      message: expect.stringContaining("önce onu geri alın") as string,
    });
  });

  it("takes the prices of another list and names what the list lacks", () => {
    const site = openEstimate();
    const { estimate } = site;
    line(site, estimate, { code: "D.1", qty: four(2) });
    line(site, estimate, { code: "S.1", qty: four(2) });
    const own = site.add("pricebook.new-price", {
      code: "YBF-1",
      description: "Panel",
      unit: "m²",
      unit_price: four(10),
    });
    line(site, estimate, { code: "YBF-1", qty: four(2) });
    site.change("pricebook.new-price", own, { unit_price: four(11) });
    const next = site.priceList({ year: 2027, kind: "official" });
    site.item(next, "d.1", 130);
    const { id, missing } = site.call<{ id: string; missing: unknown }>(
      "estimate.reprice",
      { estimate: estimate.id, priceList: next.id }
    );
    expect(missing).toEqual([{ code: "S.1", description: "S.1 işi" }]);
    // 2 × 130 + 2 × 40,50 + 2 × 11 = 363,00
    expect(site.get("estimate.estimate", id)).toMatchObject({
      price_list: next.id,
      total: 36_300,
    });
    expect(
      site.refusal("estimate.reprice", { estimate: id, priceList: "yok" })
    ).toBe("NOT_FOUND");
  });
});

it("an estimate's materials are its analyses times its quantities", () => {
  const site = openEstimate();
  const { estimate, prices } = site;
  const tile = site.item(prices, "M.1", 200, { kind: "material" });
  const mason = site.item(prices, "İ.1", 300, { kind: "labour" });
  const tiling = (code: string, perMetre: number): Row =>
    site.add("pricebook.new-price", {
      code,
      description: "Seramik",
      unit: "m²",
      overhead_rate: 0,
      lines: [
        { item: mason.id, qty: four(0.5) },
        { item: tile.id, qty: four(perMetre) },
      ],
    });
  tiling("YBF-1", 1.05);
  tiling("YBF-2", 1.1);
  line(site, estimate, { code: "YBF-1", qty: four(100) });
  line(site, estimate, { code: "YBF-2", qty: four(10) });
  line(site, estimate, { code: "D.1", qty: four(5) });
  expect(
    site.call("estimate.materials", { estimate: estimate.id })
  ).toMatchObject({
    // 105 + 11 = 116 m²; 50 + 5 = 55 hours
    rows: [
      { code: "M.1", kind: "material", qty: four(116) },
      { code: "İ.1", kind: "labour", qty: four(55) },
    ],
    without: 1,
  });
});

it("its papers have its prices, its measures and the bidders' blanks", () => {
  const site = openEstimate();
  const { estimate } = site;
  const row = line(site, estimate, { code: "D.1" });
  site.call(
    "quantity.save",
    measure(row.id, [
      { description: "Perde", count: four(4) },
      { description: "Pencere", count: four(1), is_deduction: true },
    ])
  );
  line(site, estimate, { group_name: "Boya", code: "S.1", qty: four(1) });
  const print = (output: string, params?: Values) => {
    const printed = site.engine().outputs.render({
      output,
      record: estimate.id,
      ...(params === undefined ? {} : { params }),
    });
    expect(printed.missing).toEqual([]);
    return printed;
  };
  const summary = print("estimate-summary");
  expect(summary.title).toBe("Keşif özeti ve yaklaşık maliyet KŞF-000001 R1");
  // 3 × 100 + 40,50
  expect(summary.html).toContain("340,50");
  const takeOff = print("quantity-sheet");
  expect(takeOff.widthMm).toBe(297);
  expect(takeOff.html).toContain("Pencere");
  expect(print("bid-schedule").html).not.toContain("340,50");
  expect(print("bid-schedule", { isPriced: true }).html).toContain("340,50");
  // The firm's own bid says where to pay; the schedule given to the bidders does not.
  site.call("core.settings.save", {
    key: "company.bank_accounts",
    value: [
      { bank: "Ziraat", iban: "TR330006100519786457841326", isShown: true },
    ],
  });
  expect(print("bid-schedule", { isPriced: true }).html).toContain(
    "ÖDEME İÇİN"
  );
  expect(print("bid-schedule").html).not.toContain("ÖDEME İÇİN");
  expect(
    site.engine().outputs.excel({
      output: "estimate-summary",
      record: estimate.id,
    })
  ).toMatchObject({
    fileName: {
      document: "Keşif özeti ve yaklaşık maliyet",
      detail: "KŞF-000001 R1",
    },
    tables: [
      {
        rows: [
          ["Duvar işleri", "D.1", "D.1 işi", "m²", 3, 100, 300],
          ["Boya", "S.1", "S.1 işi", "m²", 1, 40.5, 40.5],
        ],
      },
    ],
  });
  const plain = site.add("estimate.estimate", { name: "Listesiz" });
  expect(
    site.engine().outputs.render({
      output: "bid-schedule",
      record: plain.id,
    }).html
  ).toContain("Listesiz");
});

it("an estimate that is not there is said", () => {
  const site = openEstimate();
  expect(site.refusal("estimate.sheet", { estimate: "yok" })).toBe("NOT_FOUND");
});

it("a removed line comes back while its estimate is worked on", () => {
  const site = openEstimate();
  const row = line(site, site.estimate, { code: "D.1" });
  const gone = site.call<{ version: number }>("estimate.line:remove", {
    id: row.id,
    version: row.version,
  });
  const back = { id: row.id, version: gone.version };
  expect(site.call("estimate.line:restore", back)).toMatchObject({
    code: "D.1",
  });
});
