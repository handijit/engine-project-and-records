import { column, defineSchema } from "@handijitcom/engine-kit/sqlite";
import type { SchemaTable } from "@handijitcom/engine-kit/sqlite";

/** The engine's catalog short name and its tables' prefix (engine document section 1). */
const ENGINE = Object.freeze({ name: "construction", prefix: "construction_" });

/** What a quantity take-off can belong to. */
const QUANTITY_OWNERS = [
  "construction.estimate_line",
  "construction.measurement",
] as const;

const {
  anyId,
  choice,
  flag,
  key,
  optionalDay,
  optionalRef,
  optionalScaled,
  quantity,
  ref,
  required,
  scaled,
  sortText,
  text,
  whole,
} = column;

/** Section 3.1's tables in its order, by the module that writes them. */
const TABLES = {
  // pricebook
  list_value: {
    columns: {
      kind: choice(["unit", "work_group", "price_source"]),
      name: required,
      name_key: key("name"),
    },
    search: ["name"],
    unique: [["kind", "name_key"]],
  },
  price_list: {
    columns: {
      kind: choice(["official", "private"]),
      source: required,
      year: whole("$ BETWEEN 1990 AND 2100"),
      version_label: text,
      // What the list is called everywhere: its source, year and edition.
      title: required,
      title_key: key("title"),
      published_on: optionalDay,
    },
    search: ["title"],
    unique: [["title_key"]],
  },
  item: {
    columns: {
      // None: a new unit price, which no list has.
      price_list_id: optionalRef("construction_price_list"),
      code: required,
      code_key: key("code"),
      description: required,
      unit: required,
      unit_price: scaled("price4", "$ >= 0"),
      kind: choice(["item", "labour", "material", "machine"]),
      overhead_rate: optionalScaled("pct2"),
    },
    search: ["code", "description"],
    unique: [["IFNULL(price_list_id, '')", "code_key"]],
    index: [["code_key"]],
    checks: ["(price_list_id IS NULL) = (overhead_rate IS NOT NULL)"],
  },
  analysis_line: {
    columns: {
      item_id: ref("construction_item"),
      component_item_id: ref("construction_item"),
      qty: quantity,
      sort_order: whole(),
    },
    unique: [["item_id", "component_item_id"]],
    index: [["component_item_id"]],
  },
  index_value: {
    columns: {
      index_name: required,
      name_key: key("index_name"),
      month: sortText,
      value: scaled("ratio6", "$ > 0"),
      source_note: text,
    },
    search: ["index_name"],
    unique: [["name_key", "month"]],
    checks: ["length(month) = 7"],
  },
  // estimate
  estimate: {
    columns: {
      code: required,
      code_key: key("code"),
      name: required,
      revision: whole("$ >= 1"),
      // The revision this one was made from.
      parent_id: optionalRef("construction_estimate"),
      price_list_id: optionalRef("construction_price_list"),
      status: choice(["draft", "final", "transferred"]),
    },
    search: ["code", "name"],
    unique: [["code_key", "revision"]],
  },
  estimate_line: {
    columns: {
      estimate_id: ref("construction_estimate"),
      group_name: required,
      item_id: ref("construction_item"),
      // The item's price on the day it was written here.
      unit_price: scaled("price4"),
      qty: scaled("qty4"),
      amount: scaled("kurus"),
      sort_order: whole(),
    },
    unique: [["estimate_id", "group_name", "item_id"]],
    index: [["item_id"]],
  },
  // quantity
  quantity_line: {
    columns: {
      owner_type: choice(QUANTITY_OWNERS),
      owner_id: anyId,
      sort_order: whole(),
      description: text,
      sheet: text,
      floor: text,
      axis: text,
      count: optionalScaled("qty4"),
      length: optionalScaled("qty4"),
      width: optionalScaled("qty4"),
      height: optionalScaled("qty4"),
      formula: text,
      is_deduction: flag(),
      // What the measures come to, without the deduction's sign.
      qty: scaled("qty4"),
    },
    index: [["owner_type", "owner_id", "sort_order"]],
  },
} satisfies Readonly<Record<string, SchemaTable>>;

/**
 * The engine's tables (engine document section 3.1) as one migration step. Until the engine is
 * published this step may change; once a program has shipped, every change is a new step.
 */
const {
  sql: CONSTRUCTION_SCHEMA_V1_SQL,
  table: CONSTRUCTION_TABLE,
  tables: CONSTRUCTION_TABLES,
} = defineSchema(ENGINE.prefix, TABLES);

const SETTING_TABLE = CONSTRUCTION_TABLE.setting;

export {
  CONSTRUCTION_SCHEMA_V1_SQL,
  CONSTRUCTION_TABLE,
  CONSTRUCTION_TABLES,
  ENGINE,
  QUANTITY_OWNERS,
  SETTING_TABLE,
};
