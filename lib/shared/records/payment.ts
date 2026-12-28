import type { FieldIssue } from "@handijitcom/data";
import { defineRecord } from "@handijitcom/engine-kit";

const PAYMENT_KINDS = Object.freeze([
  { value: "interim", label: "Ara hakediş" },
  { value: "final", label: "Kesin hakediş" },
] as const);
type PaymentKind = (typeof PAYMENT_KINDS)[number]["value"];

/**
 * Where a payment stands: a draft has something to put right before it can be approved, an approved
 * one never changes again.
 */
const PAYMENT_STATES = Object.freeze([
  { value: "draft", label: "Eksiği var" },
  { value: "calculated", label: "Onay bekliyor" },
  { value: "approved", label: "Onaylı" },
] as const);
type PaymentState = (typeof PAYMENT_STATES)[number]["value"];

/** The states' colours (`ux/project-and-records.md` section 2). */
const PAYMENT_STATE_TONES = Object.freeze({
  draft: "warning",
  calculated: "info",
  approved: "success",
} as const satisfies Readonly<Record<PaymentState, string>>);

/** Whose form a payment's papers are printed in. */
const PAYMENT_FORMS = Object.freeze([
  { value: "payment-report", label: "İdare biçimi" },
  { value: "sub-payment", label: "Ana yüklenici biçimi" },
] as const);
type PaymentForm = (typeof PAYMENT_FORMS)[number]["value"];

/** Whose money is waited for: an approved payment that is not received or paid whole. */
const PAYMENT_MONEY = Object.freeze([
  { value: "receivable", label: "Parası gelmeyen" },
  { value: "payable", label: "Ödenmeyen taşeron" },
] as const);

/** Whose payment it is: the firm's own, or a subcontractor's. */
const PAYMENT_SIDES = Object.freeze([
  { value: "ours", label: "Kendi hakedişimiz" },
  { value: "subcontract", label: "Taşeron hakedişi" },
] as const);

const total = (label: string) =>
  ({ kind: "number", scale: "kurus", label, readOnly: true }) as const;

/** Hakediş (`payment.payment`): what is paid of a contract for one period. */
const PAYMENT = defineRecord({
  id: "payment",
  module: "payment",
  class: "main",
  channel: "payment.payment",
  terms: { one: "payment", many: "payment.plural" },
  fields: {
    contract: {
      kind: "ref",
      label: "Sözleşme",
      record: "contract",
      display: "name",
      table: "construction_contract",
      required: true,
    },
    no: { kind: "integer", label: "Hakediş no", readOnly: true },
    kind: {
      kind: "choice",
      label: "Tür",
      required: true,
      default: "interim",
      options: PAYMENT_KINDS,
    },
    is_last_interim: {
      kind: "boolean",
      label: "Son ara hakediş",
      default: false,
      help: "Kalan avansın tamamı bu hakedişte mahsup edilir.",
    },
    period_start: { kind: "date", label: "Dönem başı", readOnly: true },
    period_end: { kind: "date", label: "Dönem sonu", required: true },
    a: total("Yapılan işin toplamı (A)"),
    e: total("Bu hakedişin tutarı (E)"),
    g: total("Tahakkuk tutarı (G)"),
    h: total("Kesintiler ve mahsuplar (H)"),
    payable: total("Ödenecek"),
    received: total("Alınan / ödenen"),
    left: total("Kalan"),
    money: {
      kind: "choice",
      label: "Parası",
      readOnly: true,
      options: PAYMENT_MONEY,
    },
    side: {
      kind: "choice",
      label: "Kimin hakedişi",
      readOnly: true,
      options: PAYMENT_SIDES,
    },
    status: {
      kind: "choice",
      label: "Durum",
      readOnly: true,
      options: PAYMENT_STATES,
    },
  },
  title: "no",
  list: {
    columns: [
      { field: "no", sortable: false },
      { field: "period_end" },
      { field: "payable", sortable: false },
      { field: "left", sortable: false },
      { field: "status", sortable: false },
    ],
    defaultSort: { field: "period_end", direction: "desc" },
    filters: [
      { id: "status", label: "Durum", field: "status", kind: "choice" },
      { id: "money", label: "Parası", field: "money", kind: "choice" },
      {
        id: "side",
        label: "Kimin hakedişi",
        field: "side",
        kind: "choice",
      },
      { id: "contract", label: "Sözleşme", field: "contract", kind: "ref" },
    ],
    totals: ["payable", "received", "left"],
  },
  import: false,
  export: {
    columns: [
      "contract",
      "no",
      "kind",
      "period_start",
      "period_end",
      "a",
      "e",
      "g",
      "h",
      "payable",
      "received",
      "left",
      "status",
    ],
  },
  print: false,
});

/**
 * What came of an approved payment, or what was paid to the subcontractor for it
 * (`payment.receipt`). It is a note of the payment alone: it opens no till and no account.
 */
const RECEIPT = defineRecord({
  id: "receipt",
  module: "payment",
  class: "main",
  channel: "payment.receipt",
  terms: { one: "receipt", many: "receipt.plural" },
  fields: {
    payment: {
      kind: "ref",
      label: "Hakediş",
      record: "payment",
      display: "no",
      table: "construction_payment",
      required: true,
    },
    amount: {
      kind: "number",
      scale: "kurus",
      label: "Tutar",
      required: true,
      min: 1,
    },
    received_on: { kind: "date", label: "Tarih" },
    note: { kind: "text", label: "Açıklama", maxLength: 300 },
  },
  title: "amount",
  list: {
    columns: [
      { field: "received_on" },
      { field: "amount", sortable: false },
      { field: "note", sortable: false },
    ],
    defaultSort: { field: "received_on", direction: "asc" },
    filters: [
      { id: "payment", label: "Hakediş", field: "payment", kind: "ref" },
    ],
  },
  import: false,
  export: { columns: ["payment", "received_on", "amount", "note"] },
  print: false,
});

const closedIssues = (row: Readonly<Record<string, unknown>>): FieldIssue[] =>
  row["result"] !== null && row["closed_on"] === null
    ? [{ field: "closed_on", message: "Sonuçlandığı günü yazın." }]
    : [];

/** Hakediş itirazı (`payment.objection`): what the contractor's petition says of a payment. */
const OBJECTION = defineRecord({
  id: "objection",
  module: "payment",
  class: "main",
  channel: "payment.objection",
  terms: { one: "objection", many: "objection.plural" },
  fields: {
    payment: {
      kind: "ref",
      label: "Hakediş",
      record: "payment",
      display: "no",
      table: "construction_payment",
      required: true,
    },
    replaces: {
      kind: "ref",
      label: "Yerine yazıldığı dilekçe",
      record: "objection",
      display: "subject",
      table: "construction_objection",
    },
    petition_on: { kind: "date", label: "Dilekçe tarihi", required: true },
    subject: {
      kind: "text",
      label: "İtiraz edilen kalem",
      required: true,
      maxLength: 300,
    },
    claimed_amount: {
      kind: "number",
      scale: "kurus",
      label: "Olması gereken tutar",
      min: 0,
    },
    reason: {
      kind: "text",
      label: "Gerekçesi ve dayanağı",
      required: true,
      maxLength: 2000,
      multiline: true,
    },
    closed_on: { kind: "date", label: "Sonuçlandığı gün" },
    result: {
      kind: "text",
      label: "Sonucu",
      maxLength: 500,
      multiline: true,
    },
  },
  title: "subject",
  rules: closedIssues,
  list: {
    columns: [
      { field: "petition_on" },
      { field: "subject", sortable: false },
      { field: "claimed_amount", sortable: false },
      { field: "closed_on", sortable: false },
    ],
    defaultSort: { field: "petition_on", direction: "desc" },
    filters: [
      { id: "payment", label: "Hakediş", field: "payment", kind: "ref" },
    ],
  },
  import: false,
  export: false,
  print: false,
});

export type { PaymentForm, PaymentKind, PaymentState };
export {
  OBJECTION,
  PAYMENT,
  PAYMENT_FORMS,
  PAYMENT_KINDS,
  PAYMENT_STATE_TONES,
  PAYMENT_STATES,
  RECEIPT,
};
