import { defineRecord } from "@handijitcom/engine-kit";

/** Where a measurement stands: only an approved one enters the ledger and a payment. */
const MEASUREMENT_STATES = Object.freeze([
  { value: "entered", label: "Girildi" },
  { value: "in_review", label: "Kontrolde" },
  { value: "returned", label: "İade edildi" },
  { value: "approved", label: "Onaylı" },
] as const);
type MeasurementState = (typeof MEASUREMENT_STATES)[number]["value"];

/** The states' colours (`ux/project-and-records.md` section 2). */
const MEASUREMENT_STATE_TONES = Object.freeze({
  entered: "warning",
  in_review: "warning",
  returned: "danger",
  approved: "success",
} as const satisfies Readonly<Record<MeasurementState, string>>);

/** What a measurement's take-off, sketches and photos point at. */
const MEASUREMENT_TARGET = "construction.measurement";

/** Ataşman (`measurement.measurement`): what was measured of one contract line on one day. */
const MEASUREMENT = defineRecord({
  id: "measurement",
  module: "measurement",
  class: "main",
  channel: "measurement.measurement",
  terms: { one: "measurement", many: "measurement.plural" },
  fields: {
    code: { kind: "text", label: "No", readOnly: true, search: true },
    contract: {
      kind: "ref",
      label: "Sözleşme",
      record: "contract",
      display: "name",
      table: "construction_contract",
      required: true,
    },
    line: {
      kind: "ref",
      label: "Kalem",
      record: "contract_line",
      display: "code",
      table: "construction_contract_line",
      required: true,
    },
    measured_on: { kind: "date", label: "Ölçü tarihi", required: true },
    qty: { kind: "number", scale: "qty4", label: "Miktar" },
    subcontract: {
      kind: "ref",
      label: "İşi yapan taşeron",
      record: "contract",
      display: "name",
      table: "construction_contract",
    },
    status: {
      kind: "choice",
      label: "Durum",
      readOnly: true,
      options: MEASUREMENT_STATES,
    },
    return_note: { kind: "text", label: "İade nedeni", readOnly: true },
  },
  title: "code",
  list: {
    columns: [
      { field: "code" },
      { field: "measured_on" },
      { field: "qty", sortable: false },
      { field: "status", sortable: false },
    ],
    defaultSort: { field: "measured_on", direction: "desc" },
    filters: [
      { id: "status", label: "Durum", field: "status", kind: "choice" },
      { id: "contract", label: "Sözleşme", field: "contract", kind: "ref" },
      { id: "line", label: "Kalem", field: "line", kind: "ref" },
    ],
  },
  import: false,
  export: {
    columns: [
      "code",
      "contract",
      "line",
      "measured_on",
      "qty",
      "subcontract",
      "status",
    ],
  },
  print: false,
});

export type { MeasurementState };
export {
  MEASUREMENT,
  MEASUREMENT_STATE_TONES,
  MEASUREMENT_STATES,
  MEASUREMENT_TARGET,
};
