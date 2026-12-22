import { contactFields, contactFilters } from "@handijitcom/domain-party";
import { defineRecord } from "@handijitcom/engine-kit";
import type { FieldMap } from "@handijitcom/engine-kit";

import { omit } from "../omit";

/** What a firm is to the company; the first is a new one's. */
const FIRM_KINDS = Object.freeze([
  { value: "administration", label: "İdare" },
  { value: "employer", label: "İşveren" },
  { value: "contractor", label: "Yüklenici" },
  { value: "subcontractor", label: "Taşeron" },
] as const);

const card = omit(
  contactFields({ kinds: FIRM_KINDS, opening: "none" }),
  "e_invoice",
  // The program keeps no money of a firm.
  "balance",
  "overdue",
  "is_debtor",
  "is_overdue",
  "last_movement",
  "preferred_channel",
  "source",
  // The address is written whole, as the documents print it.
  "district",
  "city",
  "tax_office"
);
const FIELDS: FieldMap = {
  ...card,
  notes: {
    kind: "text",
    label: "Yetkili ve notlar",
    multiline: true,
    maxLength: 1000,
  },
  contract_count: {
    kind: "integer",
    label: "Sözleşme sayısı",
    readOnly: true,
  },
};

/** Firma (`party.account`): domain-party's contact, its id the account's. */
const FIRM = defineRecord({
  id: "firm",
  module: "party",
  class: "main",
  channel: "party.account",
  terms: { one: "firm", many: "firm.plural" },
  fields: FIELDS,
  title: "name",
  list: {
    columns: [
      { field: "name" },
      { field: "kind", sortable: false },
      { field: "phone", sortable: false },
      { field: "contract_count", sortable: false },
    ],
    defaultSort: { field: "name", direction: "asc" },
    filters: contactFilters(["kind"]),
  },
  import: {
    duplicates: ["tax_number"],
    headers: {
      name: ["firma", "firma adı", "ünvan", "unvan"],
      kind: ["tür", "rol"],
      tax_number: ["vergi no", "vkn", "vergi numarası"],
      phone: ["telefon", "tel"],
    },
  },
  export: {
    columns: [
      "name",
      "kind",
      "tax_number",
      "address",
      "phone",
      "email",
      "notes",
    ],
  },
  print: false,
});

export { FIRM, FIRM_KINDS };
