import type { FieldIssue } from "@handijitcom/data";
import { defineRecord } from "@handijitcom/engine-kit";
import type { FieldMap } from "@handijitcom/engine-kit";

import {
  DEDUCTION_BASES,
  DEDUCTION_KINDS,
  DEDUCTION_TEMPLATES,
} from "../rules/deduction";

const CONTRACT_ROLES = Object.freeze([
  { value: "main", label: "Ana sözleşme" },
  { value: "subcontract", label: "Taşeron sözleşmesi" },
] as const);
const CONTRACT_KINDS = Object.freeze([
  { value: "unit_price", label: "Birim fiyat" },
  { value: "lump_sum", label: "Götürü bedel" },
] as const);
const CONTRACT_STATES = Object.freeze([
  { value: "active", label: "Devam ediyor" },
  { value: "provisional_accepted", label: "Geçici kabul" },
  { value: "final_accepted", label: "Kesin kabul" },
  { value: "terminated", label: "Feshedildi" },
] as const);
type ContractState = (typeof CONTRACT_STATES)[number]["value"];

/** The states' colours (`ux/project-and-records.md` section 2). */
const CONTRACT_STATE_TONES = Object.freeze({
  active: "info",
  provisional_accepted: "warning",
  final_accepted: "success",
  terminated: "neutral",
} as const satisfies Readonly<Record<ContractState, string>>);

/** The share of the price difference that is paid (`B`), as the escalation rules give it. */
const ESCALATION_B = 900_000;

const money = (label: string, more: object = {}) =>
  ({ kind: "number", scale: "kurus", label, min: 0, ...more }) as const;
const percent = (label: string, more: object = {}) =>
  ({
    kind: "number",
    scale: "pct2",
    label,
    min: 0,
    max: 10_000,
    ...more,
  }) as const;
const words = (label: string, maxLength: number) =>
  ({ kind: "text", label, maxLength }) as const;

const FIELDS: FieldMap = {
  code: { kind: "text", label: "No", readOnly: true, search: true },
  name: {
    kind: "text",
    label: "İşin adı",
    required: true,
    maxLength: 300,
    search: true,
  },
  role: {
    kind: "choice",
    label: "Sözleşme",
    required: true,
    default: "main",
    options: CONTRACT_ROLES,
  },
  parent: {
    kind: "ref",
    label: "Ana sözleşme",
    record: "contract",
    display: "name",
    table: "construction_contract",
  },
  employer: {
    kind: "ref",
    label: "İdare / işveren",
    record: "firm",
    display: "name",
    table: "party_account",
    help: "Taşeron sözleşmesinde boş bırakırsanız sizin firmanızdır.",
  },
  contractor: {
    kind: "ref",
    label: "Yüklenici / taşeron",
    record: "firm",
    display: "name",
    table: "party_account",
    help: "Ana sözleşmede boş bırakırsanız sizin firmanızdır.",
  },
  kind: {
    kind: "choice",
    label: "Bedel türü",
    required: true,
    default: "unit_price",
    options: CONTRACT_KINDS,
  },
  is_public: {
    kind: "boolean",
    label: "Kamu ihalesi",
    default: false,
    help: "Kesinti şablonunu ve damga vergisini belirler.",
  },
  contract_no: words("Sözleşme no", 60),
  tender_no: words("İhale kayıt no (İKN)", 40),
  announced_on: {
    kind: "date",
    label: "İlan tarihi",
    help: "Kesinti oranı ilan tarihine göre değişir.",
  },
  tender_date: { kind: "date", label: "İhale tarihi" },
  signed_on: { kind: "date", label: "İmza tarihi", required: true },
  site_handover_on: { kind: "date", label: "Yer teslimi" },
  end_on: { kind: "date", label: "Sözleşmeye göre bitiş" },
  extension_days: {
    kind: "integer",
    label: "Süre uzatımı (gün)",
    default: 0,
    min: 0,
    max: 10_000,
  },
  due_on: { kind: "date", label: "İşin biteceği gün", readOnly: true },
  amount: money("Sözleşme bedeli (KDV hariç)", { required: true, min: 1 }),
  vat_rate: percent("KDV oranı (%)", { default: 2_000 }),
  advance_amount: money("Verilen avans", { default: 0 }),
  advance_recovery_rate: percent("Avans mahsup oranı (%)", {
    help: "Sözleşmede yazan oran; program önermez.",
  }),
  performance_bond_amount: money("Kesin teminat", { default: 0 }),
  overhead_rate: percent("Yeni fiyatta kâr ve genel gider (%)", {
    default: 2_500,
  }),
  price_escalation: {
    kind: "boolean",
    label: "Fiyat farkı var",
    default: false,
  },
  escalation_b: {
    kind: "number",
    scale: "ratio6",
    label: "B katsayısı",
    default: ESCALATION_B,
    min: 0,
    max: 1_000_000,
    help: "0,90 öneridir (Fiyat Farkı Esasları md. 5); sözleşmedeki değeri yazın.",
  },
  base_index_month: {
    kind: "text",
    label: "Temel endeks ayı",
    maxLength: 30,
    help: "İhale tarihinin ayı; 11.2026 gibi yazın.",
  },
  prepared_by: words("Düzenleyen", 120),
  checked_by: words("Kontrol eden", 120),
  approved_by: words("Onaylayan", 120),
  status: {
    kind: "choice",
    label: "Durum",
    readOnly: true,
    options: CONTRACT_STATES,
  },
  status_on: { kind: "date", label: "Durumun tarihi", readOnly: true },
  line_count: { kind: "integer", label: "Kalem sayısı", readOnly: true },
  line_total: money("Kalemlerin toplamı", { readOnly: true }),
  done_amount: money("Gerçekleşen iş", { readOnly: true }),
  last_payment: { kind: "integer", label: "Son hakediş", readOnly: true },
};

type ContractRow = Readonly<Record<string, unknown>>;

const contractIssues = (row: ContractRow): FieldIssue[] => {
  const has = (field: string): boolean =>
    row[field] !== null && row[field] !== undefined && row[field] !== "";
  const issues: FieldIssue[] = [];
  const need = (field: string, message: string): void => {
    if (!has(field)) issues.push({ field, message });
  };
  if (row["role"] === "subcontract") {
    need("parent", "Taşeronun bağlı olduğu ana sözleşmeyi seçin.");
    need("contractor", "Taşeronu seçin.");
  } else if (!has("contractor"))
    need("employer", "İdareyi ya da işvereni seçin.");
  if (has("employer") && row["employer"] === row["contractor"])
    issues.push({
      field: "contractor",
      message: "İki taraf aynı firma olamaz.",
    });
  if (row["is_public"] === true)
    need("announced_on", "Kamu ihalesinde ilan tarihini yazın.");
  if (Number(row["advance_amount"] ?? 0) > 0)
    need("advance_recovery_rate", "Sözleşmedeki avans mahsup oranını yazın.");
  if (row["price_escalation"] === true) {
    need("escalation_b", "B katsayısını yazın.");
    need("base_index_month", "Temel endeks ayını yazın.");
  }
  if (has("end_on") && String(row["end_on"]) < String(row["signed_on"]))
    issues.push({
      field: "end_on",
      message: "Bitiş, imza tarihinden önce olamaz.",
    });
  return issues;
};

/** Sözleşme (`contract.contract`): a job with an administration, or a part of it with a subcontractor. */
const CONTRACT = defineRecord({
  id: "contract",
  module: "contract",
  class: "main",
  channel: "contract.contract",
  terms: { one: "contract", many: "contract.plural" },
  fields: FIELDS,
  title: "name",
  rules: contractIssues,
  list: {
    columns: [
      { field: "code" },
      { field: "name", sortable: false },
      { field: "role", sortable: false },
      { field: "amount", sortable: false },
      { field: "status", sortable: false },
    ],
    defaultSort: { field: "code", direction: "desc" },
    filters: [
      { id: "status", label: "Durum", field: "status", kind: "choice" },
      { id: "role", label: "Sözleşme", field: "role", kind: "choice" },
      { id: "parent", label: "Ana sözleşme", field: "parent", kind: "ref" },
    ],
  },
  import: false,
  export: {
    columns: [
      "code",
      "name",
      "role",
      "parent",
      "employer",
      "contractor",
      "kind",
      "contract_no",
      "tender_no",
      "signed_on",
      "end_on",
      "amount",
      "done_amount",
      "status",
    ],
  },
  print: false,
});

/** Sözleşme kalemi (`contract.line`): a work of the bid schedule, or a lump sum's work group. */
const CONTRACT_LINE = defineRecord({
  id: "contract_line",
  module: "contract",
  class: "main",
  channel: "contract.line",
  terms: { one: "contract_line", many: "contract_line.plural" },
  fields: {
    contract: {
      kind: "ref",
      label: "Sözleşme",
      record: "contract",
      display: "code",
      table: "construction_contract",
      required: true,
    },
    group_name: {
      ...words("İş grubu", 120),
      help: "Boşsa son kalemin iş grubu yazılır.",
    },
    code: {
      ...words("Poz no", 40),
      search: true,
      help: "Boşsa sıradaki numara verilir.",
    },
    description: {
      ...words("Tanım", 1000),
      help: "Boşsa ana sözleşmedeki ya da listedeki tanım yazılır.",
    },
    unit: words("Birim", 20),
    contract_qty: { kind: "number", label: "Miktar", scale: "qty4", min: 0 },
    unit_price: {
      kind: "number",
      label: "Birim fiyat (KDV hariç)",
      scale: "price4",
      min: 0,
    },
    weight: {
      kind: "number",
      label: "Ödeme yüzdesi (%)",
      // A percent with four decimals is the same whole number as a share with six.
      scale: "qty4",
      min: 0,
      max: 1_000_000,
    },
    is_addition: { kind: "boolean", label: "İş artışı", default: false },
    amount: money("Tutar (KDV hariç)", { readOnly: true }),
  },
  title: "code",
  list: {
    columns: [
      { field: "group_name", sortable: false },
      { field: "code" },
      { field: "description", sortable: false },
      { field: "unit", sortable: false },
      { field: "contract_qty", sortable: false },
      { field: "unit_price", sortable: false },
      { field: "amount", sortable: false },
    ],
    defaultSort: { field: "code", direction: "asc" },
    filters: [
      { id: "contract", label: "Sözleşme", field: "contract", kind: "ref" },
    ],
  },
  import: {
    headers: {
      contract: ["sözleşme", "sözleşme no"],
      group_name: ["iş grubu", "grup", "iş kısmı"],
      code: ["poz", "poz no", "poz numarası", "sıra no"],
      description: ["tanım", "tanımı", "işin tanımı", "yapılacak işin adı"],
      unit: ["birim", "ölçü birimi", "birimi"],
      contract_qty: ["miktar", "miktarı"],
      unit_price: ["birim fiyat", "birim fiyatı", "teklif birim fiyatı"],
      weight: ["pay", "pursantaj", "ödeme yüzdesi"],
      is_addition: ["iş artışı"],
    },
  },
  export: {
    columns: [
      "contract",
      "group_name",
      "code",
      "description",
      "unit",
      "contract_qty",
      "unit_price",
      "weight",
      "amount",
    ],
  },
  print: false,
});

const deductionFields = {
  kind: {
    kind: "choice",
    label: "Tür",
    required: true,
    default: "other",
    options: DEDUCTION_KINDS,
  },
  label: { ...words("Kesintinin adı", 120), required: true },
  base: {
    kind: "choice",
    label: "Neyin üzerinden",
    required: true,
    default: "this_payment",
    options: DEDUCTION_BASES,
  },
  rate: {
    kind: "number",
    label: "Oran (%)",
    // A percent with four decimals is the same whole number as a share with six.
    scale: "qty4",
    min: 0,
    max: 1_000_000,
  },
  basis: { ...words("Dayanağı", 500), multiline: true },
} as const satisfies FieldMap;

const deductionIssues = (row: ContractRow): FieldIssue[] =>
  row["base"] !== "manual" &&
  (row["rate"] === null || row["rate"] === undefined)
    ? [{ field: "rate", message: "Oranı yazın." }]
    : [];

/** Kesinti (`contract.deduction`): what every payment of a contract is taken from. */
const DEDUCTION = defineRecord({
  id: "deduction",
  module: "contract",
  class: "main",
  channel: "contract.deduction",
  terms: { one: "deduction", many: "deduction.plural" },
  fields: {
    contract: {
      kind: "ref",
      label: "Sözleşme",
      record: "contract",
      display: "code",
      table: "construction_contract",
      required: true,
    },
    ...deductionFields,
    is_confirmed: { kind: "boolean", label: "Onaylandı", readOnly: true },
  },
  title: "label",
  rules: deductionIssues,
  list: {
    columns: [
      { field: "label" },
      { field: "base", sortable: false },
      { field: "rate", sortable: false },
    ],
    defaultSort: { field: "label", direction: "asc" },
    filters: [
      { id: "contract", label: "Sözleşme", field: "contract", kind: "ref" },
    ],
  },
  import: false,
  export: false,
  print: false,
});

/** Kesinti şablonu satırı (`contract.deduction-template`): what a new contract is offered. */
const DEDUCTION_TEMPLATE = defineRecord({
  id: "deduction_template",
  module: "contract",
  class: "main",
  channel: "contract.deduction-template",
  terms: { one: "deduction_template", many: "deduction_template.plural" },
  fields: {
    template: {
      kind: "choice",
      label: "Şablon",
      required: true,
      default: "public_2025",
      options: DEDUCTION_TEMPLATES,
    },
    ...deductionFields,
  },
  title: "label",
  rules: deductionIssues,
  list: {
    columns: [
      { field: "template" },
      { field: "label", sortable: false },
      { field: "base", sortable: false },
      { field: "rate", sortable: false },
    ],
    defaultSort: { field: "template", direction: "asc" },
    filters: [
      { id: "template", label: "Şablon", field: "template", kind: "choice" },
    ],
  },
  import: false,
  export: false,
  print: false,
});

export type { ContractState };
export {
  CONTRACT,
  CONTRACT_KINDS,
  CONTRACT_LINE,
  CONTRACT_ROLES,
  CONTRACT_STATE_TONES,
  CONTRACT_STATES,
  DEDUCTION,
  DEDUCTION_TEMPLATE,
  ESCALATION_B,
};
