import { uniqueKey } from "@handijitcom/data";
import type { DataContext } from "@handijitcom/data/sqlite";
import type { RecordService, RecordServiceRow } from "@handijitcom/engine-kit";
import { replaceChildren, tableRecord } from "@handijitcom/engine-kit/sqlite";
import type { OperationTable } from "@handijitcom/engine-kit/sqlite";
import {
  analysisPrice,
  constructionError,
  INDEX_VALUE,
  ITEM,
  monthText,
  NEW_PRICE,
  PRICE_LIST,
  PRICE_SOURCE,
  readMonth,
  UNIT,
  WORK_GROUP,
} from "@handijitcom/engine-project-and-records";
import type { ListKind } from "@handijitcom/engine-project-and-records";

import { CONSTRUCTION_TABLE } from "../schema";
import { isTaken, listWord, wordKey } from "../words";
import type { ConstructionWorld } from "../world";

const nameList = (data: DataContext, kind: ListKind): RecordService => {
  const service = tableRecord(data, {
    table: CONSTRUCTION_TABLE.list_value,
    select: "t.name AS name",
    where: `t.kind = '${kind}'`,
    name: "t.name_key",
    sorts: { name: "t.name_key" },
    write: ({ value, previous }) => {
      const name = value("name") as string;
      const name_key = wordKey(name);
      if (
        isTaken(
          data,
          "construction_list_value",
          "kind = ? AND name_key = ?",
          [kind, name_key],
          previous?.id
        )
      )
        throw constructionError("CONFLICT", "Bu ad listede var.", "name");
      return { kind, name, name_key };
    },
  });
  return {
    ...service,
    find: (_field, value) =>
      data.db
        .prepare(
          "SELECT id FROM construction_list_value WHERE kind = ? AND name_key = ? AND deleted_at IS NULL"
        )
        .all(kind, wordKey(value))
        .map((row) => (row as { id: string }).id),
  };
};

/** The analyses built of an item (`l.component_item_id`), a removed price's left out. */
const USED = `FROM construction_analysis_line l
  JOIN construction_item p ON p.id = l.item_id AND p.deleted_at IS NULL
  WHERE l.deleted_at IS NULL`;

/** The estimates' lines of an item (`l.item_id`), a removed estimate's left out. */
const ESTIMATED = `FROM construction_estimate_line l
  JOIN construction_estimate e ON e.id = l.estimate_id AND e.deleted_at IS NULL
  WHERE l.deleted_at IS NULL`;
/** A list's items by their index, which holds the items of no list under ''. */
const LISTED = `SELECT id FROM construction_item
  WHERE IFNULL(price_list_id, '') = ? AND deleted_at IS NULL`;
const ESTIMATED_TEXT = "Bu poz bir keşifte kullanılıyor; silinemez.";
const isEstimated = ({ db }: DataContext, item: string): boolean =>
  db.prepare(`SELECT 1 ${ESTIMATED} AND l.item_id = ? LIMIT 1`).get(item) !==
  undefined;

const priceListRecord = (data: DataContext): RecordService =>
  tableRecord(data, {
    table: CONSTRUCTION_TABLE.price_list,
    select: `t.title AS title, t.kind AS kind, t.source AS source, t.year AS year,
      NULLIF(t.version_label, '') AS version_label, t.published_on AS published_on,
      (SELECT COUNT(*) FROM construction_item i
        WHERE IFNULL(i.price_list_id, '') = +t.id AND i.deleted_at IS NULL) AS item_count`,
    name: "t.title_key",
    sorts: { title: "t.title_key" },
    keys: { title: "title_key" },
    write: ({ value, previous }) => {
      const source = value("source") as string;
      const year = value("year") as number;
      const version = (value("version_label") as string | null) ?? "";
      const title = [source, String(year), version].filter(Boolean).join(" ");
      const title_key = uniqueKey(title);
      if (
        isTaken(
          data,
          "construction_price_list",
          "title_key = ?",
          [title_key],
          previous?.id
        )
      )
        throw constructionError(
          "CONFLICT",
          "Bu kurumun aynı yıl ve sürümde bir listesi var.",
          "version_label"
        );
      if (
        previous !== null &&
        previous["kind"] !== value("kind") &&
        (previous["item_count"] as number) > 0
      )
        throw constructionError(
          "CONFLICT",
          "İçinde poz olan listenin türü değiştirilemez.",
          "kind"
        );
      return {
        kind: value("kind"),
        source,
        year,
        version_label: version,
        title,
        title_key,
        published_on: value("published_on"),
      };
    },
    // Its items go out of sight with it and come back with it.
    canRemove: ({ id }) => {
      if (
        data.db
          .prepare(
            `SELECT 1 ${USED} AND l.component_item_id IN
              (${LISTED}) LIMIT 1`
          )
          .get(id) !== undefined
      )
        throw constructionError(
          "CONFLICT",
          "Bu listenin pozları bir analizde kullanılıyor; liste silinemez."
        );
      if (
        data.db
          .prepare(
            `SELECT 1 FROM construction_estimate WHERE price_list_id = ? AND deleted_at IS NULL
              UNION ALL SELECT 1 ${ESTIMATED} AND l.item_id IN
                (${LISTED}) LIMIT 1`
          )
          .get(id, id) !== undefined
      )
        throw constructionError(
          "CONFLICT",
          "Bu liste bir keşifte kullanılıyor; silinemez."
        );
    },
  });

const LABEL = "t.code || ' · ' || t.description";
const CODE_TAKEN = "Bu poz no kullanılıyor.";

const itemRecord = (world: ConstructionWorld): RecordService => {
  const { data } = world;
  return tableRecord(data, {
    table: CONSTRUCTION_TABLE.item,
    select: `${LABEL} AS label, t.price_list_id AS price_list, t.code AS code,
      t.description AS description, t.unit AS unit, t.unit_price AS unit_price, t.kind AS kind,
      IFNULL(p.kind, 'new') AS source`,
    joins: "LEFT JOIN construction_price_list p ON p.id = t.price_list_id",
    where: "p.deleted_at IS NULL",
    name: "t.code_key",
    sorts: { code: "t.code_key" },
    filters: {
      "price-list": "t.price_list_id",
      source: "IFNULL(p.kind, 'new')",
      kind: "t.kind",
    },
    write: ({ value, previous }) => {
      if (previous?.["source"] === "new")
        throw constructionError(
          "WRONG_STATUS",
          "Yeni birim fiyat kendi sekmesinden değiştirilir."
        );
      if (previous?.["source"] === "official")
        throw constructionError(
          "WRONG_STATUS",
          "Kurum listesinin pozu değiştirilemez; yanlışsa silip yeniden ekleyin."
        );
      const list = value("price_list") as string;
      if (
        previous !== null &&
        list !== previous["price_list"] &&
        world.record(PRICE_LIST.id).get(list)?.["kind"] === "official"
      )
        throw constructionError(
          "INVALID",
          "Poz kurum listesine taşınamaz; kendi listelerinizden birini seçin.",
          "price_list"
        );
      const code = value("code") as string;
      const code_key = uniqueKey(code);
      if (
        isTaken(
          data,
          "construction_item",
          "IFNULL(price_list_id, '') = ? AND code_key = ?",
          [list, code_key],
          previous?.id
        )
      )
        throw constructionError("CONFLICT", CODE_TAKEN, "code");
      return {
        price_list_id: list,
        code,
        code_key,
        description: value("description"),
        unit: listWord(data, "unit", value("unit") as string),
        unit_price: value("unit_price"),
        kind: value("kind"),
        overhead_rate: null,
      };
    },
    // The analyses built of it follow its price.
    saved: (id, { previous, value }) => {
      if (previous === null || previous["unit_price"] === value("unit_price"))
        return;
      const prices = world.record(NEW_PRICE.id);
      const users = data.db
        .prepare(`SELECT p.id AS id ${USED} AND l.component_item_id = ?`)
        .all(id) as { id: string }[];
      for (const user of users) {
        const row = prices.get(user.id) as RecordServiceRow;
        prices.save({ id: row.id, version: row.version, values: {} }, row);
      }
    },
    canRemove: ({ id, source }) => {
      if (source === "new")
        throw constructionError(
          "WRONG_STATUS",
          "Yeni birim fiyat kendi sekmesinden silinir."
        );
      if (
        data.db
          .prepare(`SELECT 1 ${USED} AND l.component_item_id = ? LIMIT 1`)
          .get(id) !== undefined
      )
        throw constructionError(
          "CONFLICT",
          "Bu poz bir analizde kullanılıyor; silinemez."
        );
      if (isEstimated(data, id))
        throw constructionError("CONFLICT", ESTIMATED_TEXT);
    },
  });
};

type Line = { readonly item: string; readonly qty: number };

const newPriceRecord = (world: ConstructionWorld): RecordService => {
  const { data } = world;
  /** The analysis with each item's price; a line that cannot be is refused. */
  const priced = (lines: readonly Line[]) =>
    lines.map(({ item, qty }, index) => {
      const field = `lines.${String(index)}`;
      const row = world.record(ITEM.id).get(item);
      if (row === null || row["source"] === "new")
        throw constructionError(
          "INVALID",
          "Analize fiyat listesindeki bir pozu ya da rayici ekleyin.",
          `${field}.item`
        );
      if (qty <= 0)
        throw constructionError(
          "INVALID",
          "Miktar sıfırdan büyük olmalı.",
          `${field}.qty`
        );
      if (lines.findIndex((line) => line.item === item) !== index)
        throw constructionError(
          "INVALID",
          "Bu poz analizde var; miktarını orada artırın.",
          `${field}.item`
        );
      return { qty, price: row["unit_price"] as number };
    });
  return tableRecord(data, {
    table: CONSTRUCTION_TABLE.item,
    select: `t.code AS code, t.description AS description, t.unit AS unit,
      t.overhead_rate AS overhead_rate, t.unit_price AS unit_price`,
    where: "t.price_list_id IS NULL",
    name: "t.code_key",
    sorts: { code: "t.code_key" },
    read: ({ id }) => ({
      lines: data.db
        .prepare(
          `SELECT component_item_id AS item, qty FROM construction_analysis_line
            WHERE item_id = ? AND deleted_at IS NULL ORDER BY sort_order`
        )
        .all(id)
        .map((row) => ({ ...(row as Line) })),
    }),
    write: ({ value, previous }) => {
      const code = value("code") as string;
      const code_key = uniqueKey(code);
      if (
        isTaken(
          data,
          "construction_item",
          "price_list_id IS NULL AND code_key = ?",
          [code_key],
          previous?.id
        )
      )
        throw constructionError("CONFLICT", CODE_TAKEN, "code");
      const lines = priced((value("lines") as readonly Line[] | null) ?? []);
      const overhead_rate = (value("overhead_rate") as number | null) ?? 0;
      const asked = value("unit_price") as number | null;
      if (
        lines.length > 0 &&
        asked !== null &&
        previous !== null &&
        asked !== previous["unit_price"] &&
        JSON.stringify(value("lines")) === JSON.stringify(previous["lines"])
      )
        throw constructionError(
          "INVALID",
          "Bu fiyat analizden geliyor; analizi değiştirin.",
          "unit_price"
        );
      const unit_price =
        lines.length === 0
          ? asked
          : analysisPrice(lines, overhead_rate).unitPrice;
      if (unit_price === null)
        throw constructionError(
          "INVALID",
          "Birim fiyatı ya da analizini yazın.",
          "unit_price"
        );
      return {
        price_list_id: null,
        code,
        code_key,
        description: value("description"),
        unit: listWord(data, "unit", value("unit") as string),
        unit_price,
        kind: "item",
        overhead_rate,
      };
    },
    saved: (id, { value }) => {
      replaceChildren(
        data,
        CONSTRUCTION_TABLE.analysis_line,
        { item_id: id },
        ["component_item_id"],
        ((value("lines") as readonly Line[] | null) ?? []).map(
          ({ item, qty }, sort_order) => ({
            component_item_id: item,
            qty,
            sort_order,
          })
        )
      );
    },
    canRemove: ({ id }) => {
      if (isEstimated(data, id))
        throw constructionError("CONFLICT", ESTIMATED_TEXT);
    },
  });
};

const indexRecord = (data: DataContext): RecordService => {
  const service = tableRecord(data, {
    table: CONSTRUCTION_TABLE.index_value,
    select: `t.index_name AS index_name, t.month AS month, t.value AS value,
      NULLIF(t.source_note, '') AS source_note`,
    name: "t.name_key",
    sorts: { index_name: "t.name_key", month: "t.month" },
    write: ({ value, previous }) => {
      const month = readMonth(value("month") as string);
      if (month === null)
        throw constructionError("INVALID", "Ayı 11.2026 gibi yazın.", "month");
      const name = value("index_name") as string;
      const name_key = uniqueKey(name);
      if (
        isTaken(
          data,
          "construction_index_value",
          "name_key = ? AND month = ?",
          [name_key, month],
          previous?.id
        )
      )
        throw constructionError(
          "CONFLICT",
          "Bu endeksin o ayı yazılmış; o satırı değiştirin.",
          "month"
        );
      // One index is one name: the months after the first take its spelling.
      const known = data.db
        .prepare(
          `SELECT index_name FROM construction_index_value
            WHERE name_key = ? AND id <> ? AND deleted_at IS NULL LIMIT 1`
        )
        .get(name_key, previous?.id ?? "") as
        { index_name: string } | undefined;
      return {
        index_name: known?.index_name ?? name,
        name_key,
        month,
        value: value("value"),
        source_note: value("source_note") ?? "",
      };
    },
  });
  // A month is kept to be sorted and shown as people write it.
  const shown = (row: RecordServiceRow): RecordServiceRow => ({
    ...row,
    month: monthText(row["month"] as string),
  });
  return {
    ...service,
    get: (id) => {
      const row = service.get(id);
      return row === null ? null : shown(row);
    },
    list: (query) => {
      const page = service.list(query);
      return { ...page, rows: page.rows.map(shown) };
    },
    restore: (item) => shown(service.restore(item)),
  };
};

/** `pricebook`: the small lists, the price lists and their items, new unit prices, the indices. */
const pricebookModule = (world: ConstructionWorld): OperationTable => {
  const { bridge, data } = world;
  return {
    ...bridge(UNIT, nameList(data, "unit")),
    ...bridge(WORK_GROUP, nameList(data, "work_group")),
    ...bridge(PRICE_SOURCE, nameList(data, "price_source")),
    ...bridge(PRICE_LIST, priceListRecord(data)),
    ...bridge(ITEM, itemRecord(world)),
    ...bridge(NEW_PRICE, newPriceRecord(world)),
    ...bridge(INDEX_VALUE, indexRecord(data)),
  };
};

export { pricebookModule };
