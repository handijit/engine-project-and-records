import {
  defineConstructionProgram,
  MODULE_LIST,
} from "@handijitcom/engine-project-and-records";
import { describe, expect, it } from "vitest";

import { four, openSite } from "../support/construction";

const ITEM = "pricebook.item";
const LIST = "pricebook.price-list";
const NEW = "pricebook.new-price";
const INDEX = "pricebook.index-value";
const UNIT = "pricebook.unit";

describe("the small lists", () => {
  it("are ready on the first day, and what is deleted stays so", () => {
    const site = openSite();
    expect(site.list(UNIT).total).toBe(0);
    expect(site.call("shell.day.start")).toEqual({ today: "2026-12-23" });
    const units = site.list(UNIT).rows;
    expect(units.map(({ name }) => name)).toContain("m³");
    expect(site.list("pricebook.work-group").total).toBe(11);
    expect(site.list("pricebook.source").total).toBe(5);
    expect(site.remove(UNIT, units[0] as never)).toBeUndefined();
    site.restart();
    site.call("shell.day.start");
    expect(site.list(UNIT).total).toBe(units.length - 1);
    // They do not say the file is in use: the first start is still asked.
    expect(site.call("shell.firstRun")).toMatchObject({ due: true });
  });

  it("keep the names the user wrote before them", () => {
    const site = openSite();
    const own = site.add(UNIT, { name: "m2" });
    site.call("shell.day.start");
    expect(site.get(UNIT, own.id)["name"]).toBe("m2");
    expect(site.list(UNIT).rows.filter(({ name }) => name === "m²")).toEqual(
      []
    );
  });

  it("have a name once, m2 and m² the same one", () => {
    const site = openSite();
    const unit = site.add(UNIT, { name: "m²" });
    expect(site.refusal(`${UNIT}:save`, { name: "M2" })).toBe("CONFLICT");
    expect(site.change(UNIT, unit, { name: "m2" })["name"]).toBe("m2");
    // Each list has its own names.
    site.add("pricebook.work-group", { name: "m2" });
    expect(site.list(UNIT, { search: "m2" }).total).toBe(1);
  });

  it("are not written in a program without prices", () => {
    const site = openSite({
      program: defineConstructionProgram({
        id: "az",
        name: "Az",
        glyph: "program-frame",
        menu: ["today", "reports"],
        modules: MODULE_LIST.filter((module) => module !== "pricebook"),
      }),
    });
    site.call("shell.day.start");
    expect(site.call("shell.firstRun")).toMatchObject({ due: true });
    expect(site.read("SELECT id FROM construction_list_value")).toEqual([]);
    expect(() => site.list(UNIT)).toThrow("Bu bölüm bu programda kapalı.");
  });
});

describe("a price list", () => {
  it("is one edition of a source's year", () => {
    const site = openSite();
    const first = site.priceList();
    expect(first["title"]).toBe("Deneme Kurumu 2026");
    expect(
      site.refusal(`${LIST}:save`, {
        source: "DENEME KURUMU",
        year: 2026,
        kind: "private",
      })
    ).toBe("CONFLICT");
    const second = site.priceList({ version_label: "Temmuz" });
    expect(second["title"]).toBe("Deneme Kurumu 2026 Temmuz");
    expect(site.change(LIST, second, { year: 2027 })["title"]).toBe(
      "Deneme Kurumu 2027 Temmuz"
    );
  });

  it("keeps an institution's items as they were published", () => {
    const site = openSite();
    const list = site.priceList({ kind: "official" });
    const item = site.item(list, "15.1", 100);
    expect(item["source"]).toBe("official");
    expect(site.unchanged(ITEM, item, { unit_price: four(90) })).toBe(
      "WRONG_STATUS"
    );
    expect(site.unchanged(LIST, list, { kind: "private" })).toBe("CONFLICT");
    // A wrong one is deleted and written again.
    expect(site.remove(ITEM, item)).toBeUndefined();
    site.item(list, "15.1", 90);
    expect(site.list(ITEM).total).toBe(1);
  });

  it("goes with its items and comes back with them", () => {
    const site = openSite();
    const list = site.priceList();
    const item = site.item(list, "15.1", 100);
    const gone = site.call<{ id: string; version: number }>(`${LIST}:remove`, {
      id: list.id,
      version: site.get(LIST, list.id).version,
    });
    expect(site.list(ITEM).total).toBe(0);
    expect(site.refusal(`${ITEM}:get`, item.id)).toBe("NOT_FOUND");
    site.call(`${LIST}:restore`, { id: gone.id, version: gone.version });
    expect(site.list(ITEM).rows).toMatchObject([{ id: item.id }]);
  });
});

describe("an item", () => {
  it("has its number once in a list", () => {
    const site = openSite();
    const list = site.priceList();
    const other = site.priceList({ year: 2025 });
    const item = site.item(list, "y.15.1", 100);
    expect(
      site.refusal(`${ITEM}:save`, {
        price_list: list.id,
        code: "Y.15.1",
        description: "İş",
        unit: "m",
        unit_price: 1,
      })
    ).toBe("CONFLICT");
    site.item(other, "y.15.1", 80);
    expect(site.change(ITEM, item, { unit_price: four(110) })).toMatchObject({
      code: "y.15.1",
      unit_price: four(110),
      source: "private",
    });
    expect(
      site.list(ITEM, { filters: { "price-list": [other.id] } }).rows
    ).toMatchObject([{ unit_price: four(80) }]);
  });

  it("takes its unit as the list writes it", () => {
    const site = openSite();
    site.call("shell.day.start");
    const list = site.priceList();
    expect(site.item(list, "1", 1, { unit: "M3" })["unit"]).toBe("m³");
    expect(site.item(list, "2", 1, { unit: "sefer" })["unit"]).toBe("sefer");
  });

  it("is found by its number and its words from the top bar", () => {
    const site = openSite();
    const item = site.item(site.priceList(), "15.120.1001", 1, {
      description: "Makine ile kazı",
    });
    for (const text of ["15.120", "makine kazi"])
      expect(site.call("shell.search", { text })).toEqual([
        expect.objectContaining({ id: item.id, title: "15.120.1001" }),
      ]);
  });
});

describe("a new unit price", () => {
  const open = () => {
    const site = openSite();
    const list = site.priceList();
    const tile = site.item(list, "M.1", 486.335, { kind: "material" });
    const labour = site.item(list, "İ.1", 312.5, { kind: "labour" });
    const price = site.add(NEW, {
      code: "YBF-1",
      description: "Kaymaz seramik",
      unit: "m²",
      overhead_rate: 2_500,
      lines: [
        { item: tile.id, qty: four(1.05) },
        { item: labour.id, qty: four(0.333) },
      ],
    });
    return { site, list, tile, labour, price };
  };

  it("is its analysis: rounded lines, then profit and overhead", () => {
    const { price } = open();
    // 510,65 + 104,06 = 614,71; %25 is 153,68.
    expect(price["unit_price"]).toBe(four(768.39));
    expect(price["lines"]).toHaveLength(2);
  });

  it("follows the price of what it is built of", () => {
    const { labour, price, site, tile } = open();
    site.change(ITEM, tile, { description: "Seramik" });
    expect(site.get(NEW, price.id).version).toBe(price.version);
    site.change(ITEM, labour, { unit_price: four(400) });
    // 510,65 + 133,20 = 643,85; %25 is 160,96.
    expect(site.get(NEW, price.id)["unit_price"]).toBe(four(804.81));
  });

  it("holds the items of its analysis", () => {
    const { labour, list, price, site, tile } = open();
    expect(site.remove(ITEM, tile)).toBe("CONFLICT");
    expect(site.remove(LIST, list)).toBe("CONFLICT");
    site.change(NEW, price, { lines: [{ item: labour.id, qty: four(1) }] });
    expect(site.get(NEW, price.id)["unit_price"]).toBe(four(390.63));
    expect(site.remove(ITEM, tile)).toBeUndefined();
    expect(site.remove(NEW, price)).toBeUndefined();
    expect(site.remove(LIST, list)).toBeUndefined();
  });

  it("may be agreed without an analysis, but not left without a price", () => {
    const { site } = open();
    const agreed = { code: "YBF-2", description: "Panel", unit: "m²" };
    expect(site.refusal(`${NEW}:save`, agreed)).toBe("INVALID");
    const price = site.add(NEW, {
      ...agreed,
      overhead_rate: null,
      unit_price: four(1_840),
    });
    expect(price).toMatchObject({ unit_price: four(1_840), lines: [] });
    expect(site.refusal(`${NEW}:save`, { ...agreed, unit_price: 1 })).toBe(
      "CONFLICT"
    );
  });

  it("refuses an analysis that cannot be", () => {
    const { price, site, tile } = open();
    const refused = (...lines: { item: string; qty: number }[]) =>
      site.unchanged(NEW, price, { lines });
    const line = { item: tile.id, qty: four(1) };
    expect(refused({ ...line, qty: 0 })).toBe("INVALID");
    expect(refused(line, line)).toBe("INVALID");
    expect(refused({ ...line, item: price.id })).toBe("INVALID");
    expect(refused({ ...line, item: "yok" })).toBeDefined();
  });

  it("is seen among the items, and changed only in its own tab", () => {
    const { price, site } = open();
    const [seen] = site.list(ITEM, { filters: { source: ["new"] } }).rows;
    expect(seen).toMatchObject({ id: price.id, code: "YBF-1" });
    const item = seen as typeof price;
    expect(
      site.unchanged(ITEM, item, {
        price_list: site.priceList({ year: 2024 }).id,
      })
    ).toBe("WRONG_STATUS");
    expect(site.remove(ITEM, item)).toBe("WRONG_STATUS");
  });
});

describe("an index", () => {
  const value = (more: object = {}) => ({
    index_name: "Yİ-ÜFE",
    month: "11.2026",
    value: 4_215_180_000,
    ...more,
  });

  it("has one value a month, under one name", () => {
    const site = openSite();
    const first = site.add(INDEX, value());
    expect(site.refusal(`${INDEX}:save`, value({ month: "Kasım 2026" }))).toBe(
      "CONFLICT"
    );
    const second = site.add(
      INDEX,
      value({ index_name: "yi-üfe", month: "2026-12" })
    );
    expect(second).toMatchObject({ index_name: "Yİ-ÜFE", month: "12.2026" });
    expect(site.list(INDEX).rows.map(({ month }) => month)).toEqual([
      "12.2026",
      "11.2026",
    ]);
    // Alone it may be named again.
    site.remove(INDEX, second);
    expect(
      site.change(INDEX, first, { index_name: "Yi-Üfe" })["index_name"]
    ).toBe("Yi-Üfe");
  });

  it("refuses what is no month", () => {
    const site = openSite();
    expect(site.refusal(`${INDEX}:save`, value({ month: "13.2026" }))).toBe(
      "INVALID"
    );
    expect(
      site.refusal(`${INDEX}:get`, "01a29f95-aff0-7531-97e6-fb7bed1b52c5")
    ).toBe("NOT_FOUND");
  });

  it("comes back as it was shown", () => {
    const site = openSite();
    const row = site.add(INDEX, value());
    const gone = site.call<{ id: string; version: number }>(`${INDEX}:remove`, {
      id: row.id,
      version: row.version,
    });
    expect(
      site.call(`${INDEX}:restore`, { id: gone.id, version: gone.version })
    ).toMatchObject({ month: "11.2026" });
  });
});
