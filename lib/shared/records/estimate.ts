import { defineRecord } from "@handijitcom/engine-kit";

/** Where an estimate stands: only a draft is worked on. */
const ESTIMATE_STATES = Object.freeze([
  { value: "draft", label: "Taslak" },
  { value: "transferred", label: "Sözleşmeye aktarıldı" },
  { value: "final", label: "Önceki revizyon" },
] as const);

type EstimateState = (typeof ESTIMATE_STATES)[number]["value"];

/** The states' colours (TASARIM section 7, `ux/project-and-records.md` section 2). */
const ESTIMATE_STATE_TONES = Object.freeze({
  draft: "info",
  transferred: "success",
  final: "neutral",
} as const satisfies Readonly<Record<EstimateState, string>>);

/** Keşif (`estimate.estimate`): the works of a job with their quantities and prices. */
const ESTIMATE = defineRecord({
  id: "estimate",
  module: "estimate",
  class: "main",
  channel: "estimate.estimate",
  terms: { one: "estimate", many: "estimate.plural" },
  fields: {
    reference: { kind: "text", label: "Keşif", readOnly: true, search: true },
    code: { kind: "text", label: "No", readOnly: true, search: true },
    revision: { kind: "integer", label: "Revizyon", readOnly: true },
    name: {
      kind: "text",
      label: "İşin adı",
      required: true,
      maxLength: 300,
      search: true,
    },
    price_list: {
      kind: "ref",
      label: "Fiyat listesi",
      record: "price_list",
      display: "title",
      table: "construction_price_list",
      help: "Yazdığınız poz numaraları bu listede aranır.",
    },
    total: {
      kind: "number",
      scale: "kurus",
      label: "Yaklaşık maliyet (KDV hariç)",
      readOnly: true,
    },
    line_count: { kind: "integer", label: "Poz sayısı", readOnly: true },
    status: {
      kind: "choice",
      label: "Durum",
      readOnly: true,
      options: ESTIMATE_STATES,
    },
  },
  title: "reference",
  list: {
    columns: [
      { field: "code" },
      { field: "name", sortable: false },
      { field: "revision", sortable: false },
      { field: "total", sortable: false },
      { field: "status", sortable: false },
    ],
    defaultSort: { field: "code", direction: "desc" },
    filters: [
      { id: "status", label: "Durum", field: "status", kind: "choice" },
    ],
  },
  import: false,
  export: {
    columns: ["code", "revision", "name", "price_list", "total", "status"],
  },
  print: false,
});

/** A line of an estimate (`estimate.line`): how much of an item, under which work group. */
const ESTIMATE_LINE = defineRecord({
  id: "estimate_line",
  module: "estimate",
  class: "main",
  channel: "estimate.line",
  terms: { one: "estimate_line", many: "estimate_line.plural" },
  fields: {
    estimate: {
      kind: "ref",
      label: "Keşif",
      record: "estimate",
      display: "reference",
      table: "construction_estimate",
      required: true,
    },
    group_name: {
      kind: "text",
      label: "İş grubu",
      maxLength: 120,
      help: "Boşsa son pozun iş grubu yazılır.",
    },
    item: {
      kind: "ref",
      label: "Listeden poz",
      record: "item",
      display: "label",
      table: "construction_item",
    },
    code: { kind: "text", label: "Poz no", maxLength: 40 },
    description: {
      kind: "text",
      label: "Tanım",
      maxLength: 1000,
      help: "Hiçbir listede olmayan iş, tanımıyla yazılınca kendi pozunuz olur.",
    },
    unit: { kind: "text", label: "Birim", maxLength: 20 },
    qty: { kind: "number", label: "Miktar", scale: "qty4", min: 0 },
    unit_price: {
      kind: "number",
      label: "Birim fiyat (KDV hariç)",
      scale: "price4",
      min: 0,
    },
    amount: {
      kind: "number",
      label: "Tutar (KDV hariç)",
      scale: "kurus",
      readOnly: true,
    },
    measure_count: {
      kind: "integer",
      label: "Metraj satırı",
      readOnly: true,
    },
    is_own: { kind: "boolean", label: "Kendi pozunuz", readOnly: true },
  },
  title: "code",
  list: {
    columns: [
      { field: "group_name", sortable: false },
      { field: "code" },
      { field: "description", sortable: false },
      { field: "unit", sortable: false },
      { field: "qty", sortable: false },
      { field: "unit_price", sortable: false },
      { field: "amount", sortable: false },
    ],
    defaultSort: { field: "code", direction: "asc" },
    filters: [
      { id: "estimate", label: "Keşif", field: "estimate", kind: "ref" },
    ],
  },
  import: {
    headers: {
      estimate: ["keşif", "keşif no"],
      group_name: ["iş grubu", "grup", "iş kısmı"],
      code: ["poz", "poz no", "poz numarası", "sıra no"],
      qty: ["miktar", "miktarı", "keşif miktarı"],
    },
  },
  export: {
    columns: [
      "estimate",
      "group_name",
      "code",
      "description",
      "unit",
      "qty",
      "unit_price",
      "amount",
    ],
  },
  print: false,
});

export type { EstimateState };
export { ESTIMATE, ESTIMATE_LINE, ESTIMATE_STATE_TONES, ESTIMATE_STATES };
