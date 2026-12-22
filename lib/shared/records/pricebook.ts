import { defineRecord } from "@handijitcom/engine-kit";

/** Whose prices a list has: an institution's published ones never change afterwards. */
const PRICE_LIST_KINDS = Object.freeze([
  { value: "official", label: "Kurum listesi" },
  { value: "private", label: "Kendi listemiz" },
] as const);

/** What an item is: a work, or a rate its analysis is built of. */
const ITEM_KINDS = Object.freeze([
  { value: "item", label: "Poz" },
  { value: "labour", label: "İşçilik" },
  { value: "material", label: "Malzeme" },
  { value: "machine", label: "Makine" },
] as const);

const ITEM_SOURCES = Object.freeze([
  { value: "official", label: "Kurum" },
  { value: "private", label: "Kendi" },
  { value: "new", label: "Yeni birim fiyat" },
] as const);

const CODE = {
  kind: "text",
  label: "Poz no",
  required: true,
  maxLength: 40,
  search: true,
} as const;
const DESCRIPTION = {
  kind: "text",
  label: "Tanım",
  required: true,
  maxLength: 2_000,
  search: true,
} as const;
const UNIT_FIELD = {
  kind: "text",
  label: "Birim",
  required: true,
  maxLength: 20,
} as const;

/** Fiyat listesi (`pricebook.price-list`): one edition of an institution's or the firm's prices. */
const PRICE_LIST = defineRecord({
  id: "price_list",
  module: "pricebook",
  class: "main",
  channel: "pricebook.price-list",
  terms: { one: "price_list", many: "price_list.plural" },
  fields: {
    title: { kind: "text", label: "Liste", readOnly: true, search: true },
    source: { kind: "text", label: "Kurum", required: true, maxLength: 120 },
    year: {
      kind: "integer",
      label: "Yıl",
      required: true,
      min: 1990,
      max: 2100,
    },
    version_label: {
      kind: "text",
      label: "Sürüm",
      maxLength: 40,
      help: "Aynı yıl birden çok liste yayımlandıysa ayırmak için yazın.",
    },
    kind: {
      kind: "choice",
      label: "Tür",
      required: true,
      default: "official",
      options: PRICE_LIST_KINDS,
      help: "Kurum listesinin pozları sonradan değiştirilemez.",
    },
    published_on: { kind: "date", label: "Yayım tarihi" },
    item_count: { kind: "integer", label: "Poz sayısı", readOnly: true },
  },
  title: "title",
  list: {
    columns: [
      { field: "title" },
      { field: "kind", sortable: false },
      { field: "published_on", sortable: false },
      { field: "item_count", sortable: false },
    ],
    defaultSort: { field: "title", direction: "asc" },
  },
  import: false,
  export: {
    columns: ["source", "year", "version_label", "kind", "published_on"],
  },
  print: false,
});

/** Poz (`pricebook.item`): a priced work or rate of a list; a new unit price is read here too. */
const ITEM = defineRecord({
  id: "item",
  module: "pricebook",
  class: "main",
  channel: "pricebook.item",
  terms: { one: "item", many: "item.plural" },
  fields: {
    label: { kind: "text", label: "Poz", readOnly: true, search: true },
    price_list: {
      kind: "ref",
      label: "Fiyat listesi",
      record: "price_list",
      display: "title",
      table: "construction_price_list",
      required: true,
    },
    code: CODE,
    description: DESCRIPTION,
    unit: UNIT_FIELD,
    unit_price: {
      kind: "number",
      label: "Birim fiyat (KDV hariç)",
      scale: "price4",
      required: true,
      min: 0,
    },
    kind: {
      kind: "choice",
      label: "Tür",
      required: true,
      default: "item",
      options: ITEM_KINDS,
    },
    source: {
      kind: "choice",
      label: "Kaynak",
      readOnly: true,
      options: ITEM_SOURCES,
    },
  },
  title: "label",
  list: {
    columns: [
      { field: "code" },
      { field: "description", sortable: false },
      { field: "unit", sortable: false },
      { field: "unit_price", sortable: false },
      { field: "source", sortable: false },
      { field: "price_list", sortable: false },
    ],
    defaultSort: { field: "code", direction: "asc" },
    filters: [
      { id: "price-list", label: "Liste", field: "price_list", kind: "ref" },
      { id: "source", label: "Kaynak", field: "source", kind: "choice" },
      { id: "kind", label: "Tür", field: "kind", kind: "choice" },
    ],
  },
  import: {
    headers: {
      price_list: ["liste", "fiyat listesi"],
      code: ["poz", "poz no", "poz numarası", "sıra no", "rayiç no"],
      description: ["tanım", "tanımı", "açıklama", "imalatın cinsi", "poz adı"],
      unit: ["ölçü birimi", "birimi"],
      unit_price: ["birim fiyatı", "fiyat", "fiyatı", "birim fiyat (tl)"],
      kind: ["türü", "cinsi"],
    },
  },
  export: {
    columns: [
      "price_list",
      "code",
      "description",
      "unit",
      "unit_price",
      "kind",
    ],
  },
  print: false,
});

/** Yeni birim fiyat (`pricebook.new-price`): a price no list has, agreed or built by an analysis. */
const NEW_PRICE = defineRecord({
  id: "new_price",
  module: "pricebook",
  class: "main",
  channel: "pricebook.new-price",
  terms: { one: "new_price", many: "new_price.plural" },
  fields: {
    code: CODE,
    description: DESCRIPTION,
    unit: UNIT_FIELD,
    lines: {
      kind: "rows",
      label: "Analiz",
      maxRows: 100,
      columns: {
        item: {
          kind: "ref",
          label: "Poz ya da rayiç",
          record: "item",
          display: "label",
          table: "construction_item",
          required: true,
        },
        qty: { kind: "number", label: "Miktar", scale: "qty4", required: true },
      },
    },
    overhead_rate: {
      kind: "number",
      label: "Kâr ve genel gider (%)",
      scale: "pct2",
      default: 2_500,
      min: 0,
      max: 10_000,
    },
    unit_price: {
      kind: "number",
      label: "Birim fiyat (KDV hariç)",
      scale: "price4",
      min: 0,
      help: "Analiz yazarsanız fiyatı program hesaplar.",
    },
  },
  title: "code",
  list: {
    columns: [
      { field: "code" },
      { field: "description", sortable: false },
      { field: "unit", sortable: false },
      { field: "unit_price", sortable: false },
    ],
    defaultSort: { field: "code", direction: "asc" },
  },
  import: false,
  export: {
    columns: ["code", "description", "unit", "overhead_rate", "unit_price"],
  },
  print: false,
});

/** Endeks değeri (`pricebook.index-value`): a TÜİK index's value of one month. */
const INDEX_VALUE = defineRecord({
  id: "index_value",
  module: "pricebook",
  class: "main",
  channel: "pricebook.index-value",
  terms: { one: "index_value", many: "index_value.plural" },
  fields: {
    index_name: {
      kind: "text",
      label: "Endeks",
      required: true,
      maxLength: 200,
      search: true,
      help: "TÜİK’in yayımladığı adıyla.",
    },
    month: {
      kind: "text",
      label: "Ay",
      required: true,
      maxLength: 30,
      help: "11.2026 gibi yazın.",
    },
    value: {
      kind: "number",
      label: "Değer",
      scale: "ratio6",
      required: true,
      min: 1,
    },
    source_note: { kind: "text", label: "Not", maxLength: 300 },
  },
  title: "index_name",
  list: {
    columns: [
      { field: "index_name" },
      { field: "month" },
      { field: "value", sortable: false },
      { field: "source_note", sortable: false },
    ],
    defaultSort: { field: "month", direction: "desc" },
  },
  import: {
    headers: {
      index_name: ["endeks adı", "endeks"],
      month: ["dönem", "ay"],
      value: ["endeks değeri", "değeri"],
      source_note: ["kaynak", "açıklama"],
    },
  },
  export: { columns: ["index_name", "month", "value", "source_note"] },
  print: false,
});

export {
  INDEX_VALUE,
  ITEM,
  ITEM_KINDS,
  ITEM_SOURCES,
  NEW_PRICE,
  PRICE_LIST,
  PRICE_LIST_KINDS,
};
