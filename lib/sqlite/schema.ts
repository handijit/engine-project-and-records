import { column, defineSchema } from "@handijitcom/engine-kit/sqlite";
import type { SchemaTable } from "@handijitcom/engine-kit/sqlite";
import {
  DEDUCTION_BASES,
  DEDUCTION_KINDS,
  DEDUCTION_TEMPLATES,
  MEASUREMENT_STATES,
} from "@handijitcom/engine-project-and-records";

/** The engine's catalog short name and its tables' prefix (engine document section 1). */
const ENGINE = Object.freeze({ name: "construction", prefix: "construction_" });

/** What a quantity take-off can belong to. */
const QUANTITY_OWNERS = [
  "construction.estimate_line",
  "construction.measurement",
] as const;

const valuesOf = <V extends string>(
  options: readonly { readonly value: V }[]
): readonly V[] => options.map(({ value }) => value);
const DEDUCTION_KIND_IDS = valuesOf(DEDUCTION_KINDS);
const DEDUCTION_BASE_IDS = valuesOf(DEDUCTION_BASES);
const DEDUCTION_TEMPLATE_IDS = valuesOf(DEDUCTION_TEMPLATES);
const MEASUREMENT_STATE_IDS = valuesOf(MEASUREMENT_STATES);

const {
  anyId,
  choice,
  flag,
  key,
  day,
  optionalDay,
  optionalInstant,
  optionalRef,
  optionalScaled,
  optionalText,
  quantity,
  ref,
  required,
  scaled,
  signed,
  optionalSigned,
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
  // contract
  contract: {
    columns: {
      code: required,
      code_key: key("code"),
      name: required,
      role: choice(["main", "subcontract"]),
      parent_contract_id: optionalRef("construction_contract"),
      // The side left empty is the company itself.
      employer_id: optionalRef("party_account"),
      contractor_id: optionalRef("party_account"),
      kind: choice(["unit_price", "lump_sum"]),
      is_public: flag(),
      contract_no: text,
      tender_no: text,
      announced_on: optionalDay,
      tender_date: optionalDay,
      signed_on: day,
      site_handover_on: optionalDay,
      end_on: optionalDay,
      extension_days: whole(),
      amount: scaled("kurus", "$ > 0"),
      vat_rate: scaled("pct2"),
      advance_amount: scaled("kurus"),
      advance_recovery_rate: optionalScaled("pct2"),
      performance_bond_amount: scaled("kurus"),
      overhead_rate: scaled("pct2"),
      price_escalation: flag(),
      escalation_b: optionalScaled("ratio6"),
      base_index_month: optionalText,
      prepared_by: text,
      checked_by: text,
      approved_by: text,
      status: choice([
        "active",
        "provisional_accepted",
        "final_accepted",
        "terminated",
      ]),
      status_on: optionalDay,
      // The estimate its lines were taken from.
      estimate_id: optionalRef("construction_estimate"),
    },
    search: ["code", "name", "contract_no", "tender_no"],
    unique: [["code_key"]],
    index: [["parent_contract_id"], ["employer_id"], ["contractor_id"]],
    checks: [
      "role = 'main' OR parent_contract_id IS NOT NULL",
      "employer_id IS NOT NULL OR contractor_id IS NOT NULL",
    ],
  },
  contract_line: {
    columns: {
      contract_id: ref("construction_contract"),
      item_id: optionalRef("construction_item"),
      group_name: required,
      code: required,
      code_key: key("code"),
      description: required,
      unit: required,
      contract_qty: scaled("qty4"),
      unit_price: scaled("price4"),
      // A lump sum's share of the contract amount, whole at 1,000000.
      weight: scaled("ratio6"),
      amount: scaled("kurus"),
      parent_line_id: optionalRef("construction_contract_line"),
      is_addition: flag(),
      sort_order: whole(),
    },
    search: ["code", "description"],
    unique: [["contract_id", "group_name", "code_key", "is_addition"]],
    index: [["item_id"], ["parent_line_id"]],
  },
  deduction_template: {
    columns: {
      template: choice(DEDUCTION_TEMPLATE_IDS),
      kind: choice(DEDUCTION_KIND_IDS),
      label: required,
      base: choice(DEDUCTION_BASE_IDS),
      rate: optionalScaled("ratio6"),
      basis: text,
      sort_order: whole(),
    },
    search: ["label"],
    unique: [["template", "label"]],
  },
  deduction_def: {
    columns: {
      contract_id: ref("construction_contract"),
      kind: choice(DEDUCTION_KIND_IDS),
      label: required,
      base: choice(DEDUCTION_BASE_IDS),
      rate: optionalScaled("ratio6"),
      basis: text,
      sort_order: whole(),
      // None: a suggestion nobody has looked at; it enters no payment.
      confirmed_at: optionalInstant,
    },
    search: ["label"],
    unique: [["contract_id", "label"]],
  },
  escalation_coef: {
    columns: {
      contract_id: ref("construction_contract"),
      symbol: required,
      index_name: required,
      coef: scaled("ratio6", "$ > 0"),
      sort_order: whole(),
    },
    unique: [["contract_id", "symbol"]],
  },
  schedule: {
    columns: {
      contract_id: ref("construction_contract"),
      month: sortText,
      planned_amount: scaled("kurus"),
    },
    unique: [["contract_id", "month"]],
    checks: ["length(month) = 7"],
  },
  // payment
  payment: {
    columns: {
      contract_id: ref("construction_contract"),
      no: whole("$ >= 1"),
      is_opening: flag(),
      kind: choice(["interim", "final"]),
      is_last_interim: flag(),
      period_start: optionalDay,
      period_end: day,
      a_amount: signed("kurus"),
      b_amount: signed("kurus"),
      c_amount: signed("kurus"),
      d_amount: signed("kurus"),
      e_amount: signed("kurus"),
      f_amount: signed("kurus"),
      g_amount: signed("kurus"),
      h_amount: signed("kurus"),
      payable_amount: signed("kurus"),
      status: choice(["draft", "calculated", "approved"]),
      approved_at: optionalInstant,
    },
    unique: [["contract_id", "no"]],
  },
  payment_line: {
    columns: {
      payment_id: ref("construction_payment"),
      contract_line_id: ref("construction_contract_line"),
      // A lump sum's are percents of the line, `50` for half.
      prev_qty: scaled("qty4"),
      period_qty: signed("qty4"),
      cum_qty: scaled("qty4"),
      unit_price: scaled("price4"),
      cum_amount: scaled("kurus"),
    },
    unique: [["payment_id", "contract_line_id"]],
    index: [["contract_line_id"]],
  },
  payment_deduction: {
    columns: {
      payment_id: ref("construction_payment"),
      deduction_def_id: optionalRef("construction_deduction_def"),
      kind: choice(DEDUCTION_KIND_IDS),
      label: required,
      // What the user wrote for a deduction whose base is not the payment's own.
      entered_amount: optionalScaled("kurus"),
      base_amount: optionalSigned("kurus"),
      rate: optionalScaled("ratio6"),
      amount: signed("kurus"),
      // The deduction a refund gives back, by its name.
      refund_of: text,
      note: text,
      sort_order: whole(),
    },
    unique: [["payment_id", "sort_order"]],
    index: [["deduction_def_id"]],
  },
  payment_escalation: {
    columns: {
      payment_id: ref("construction_payment"),
      work_month: sortText,
      index_month: sortText,
      work_amount: signed("kurus"),
      advance_amount: scaled("kurus"),
      b: scaled("ratio6"),
      pn: optionalScaled("ratio6"),
      amount: optionalSigned("kurus"),
      status: choice(["calculated", "deferred"]),
      // The row put off earlier that this one pays.
      settles_id: optionalRef("construction_payment_escalation"),
    },
    unique: [["payment_id", "work_month", "IFNULL(settles_id, '')"]],
    index: [["settles_id"]],
    checks: ["length(work_month) = 7", "length(index_month) = 7"],
  },
  objection: {
    columns: {
      payment_id: ref("construction_payment"),
      // Written before the approval: the report was approved with its sentence.
      is_in_report: flag(),
      // Printed or saved as a PDF: what it says stands from then on.
      is_printed: flag(),
      // The petition this one is written in the place of.
      replaces_id: optionalRef("construction_objection"),
      petition_on: day,
      subject: required,
      claimed_amount: optionalScaled("kurus"),
      reason: required,
      closed_on: optionalDay,
      result: text,
    },
    search: ["subject"],
    unique: [["replaces_id"]],
    index: [["payment_id"]],
  },
  // measurement
  measurement: {
    columns: {
      code: required,
      code_key: key("code"),
      contract_id: ref("construction_contract"),
      contract_line_id: ref("construction_contract_line"),
      measured_on: day,
      // A lump sum's is the percent made until that day, `50` for half; a correction is a minus.
      qty: signed("qty4"),
      // The subcontract whose payment the same work enters.
      subcontract_id: optionalRef("construction_contract"),
      status: choice(MEASUREMENT_STATE_IDS),
      reviewed_at: optionalInstant,
      return_note: text,
      // The payments it entered: the contract's own and the subcontract's.
      payment_id: optionalRef("construction_payment"),
      sub_payment_id: optionalRef("construction_payment"),
    },
    search: ["code"],
    unique: [["code_key"]],
    index: [
      ["contract_id", "status"],
      // The oldest work no payment has, asked of every contract in the list.
      ["contract_id", "payment_id", "measured_on"],
      ["contract_line_id"],
      ["subcontract_id", "sub_payment_id", "measured_on"],
      ["payment_id"],
      ["sub_payment_id"],
    ],
    checks: ["status <> 'returned' OR return_note <> ''"],
  },
} satisfies Readonly<Record<string, SchemaTable>>;

/** The engine's first tables, as they were published: this step never changes. */
const { sql: CONSTRUCTION_SCHEMA_V1_SQL } = defineSchema(ENGINE.prefix, TABLES);

/** What the measurements said of a month when its row was kept; empty on a row of version 1. */
const measured_amount = optionalSigned("kurus");
const CONSTRUCTION_SCHEMA_V2_SQL = `ALTER TABLE ${ENGINE.prefix}payment_escalation ADD COLUMN measured_amount ${measured_amount.sql};`;

/** How many times a payment's approval was taken back: each approval has papers of its own. */
const reopened = whole("$ >= 0", 0);
const CONSTRUCTION_SCHEMA_V3_SQL = `ALTER TABLE ${ENGINE.prefix}payment ADD COLUMN reopened ${reopened.sql.replaceAll("$", "reopened")};`;

/** What came of a payment, or what was paid to a subcontractor for one: no till and no account. */
const RECEIPTS = {
  payment_receipt: {
    columns: {
      payment_id: ref("construction_payment"),
      amount: scaled("kurus", "$ > 0"),
      received_on: optionalDay,
      note: text,
    },
    index: [["payment_id"]],
  },
} satisfies Readonly<Record<string, SchemaTable>>;
/**
 * Whether the payment's money is waited for: set by its approval. One approved by an older
 * release, which asked nobody whether the money came, is told as unpaid nowhere.
 */
const is_awaited = flag();
const receiptsSql = defineSchema(ENGINE.prefix, RECEIPTS).sql.slice(
  // Without the settings table every schema starts with: the first step made it.
  defineSchema(ENGINE.prefix, {}).sql.length
);
const CONSTRUCTION_SCHEMA_V4_SQL = `${receiptsSql}
ALTER TABLE ${ENGINE.prefix}payment ADD COLUMN is_awaited ${is_awaited.sql.replaceAll("$", "is_awaited")};`;

/** The tables (engine document section 3.1) as every step has left them. */
const { table: CONSTRUCTION_TABLE, tables: CONSTRUCTION_TABLES } = defineSchema(
  ENGINE.prefix,
  {
    ...TABLES,
    payment: {
      ...TABLES.payment,
      columns: { ...TABLES.payment.columns, reopened, is_awaited },
    },
    ...RECEIPTS,
    payment_escalation: {
      ...TABLES.payment_escalation,
      columns: { ...TABLES.payment_escalation.columns, measured_amount },
    },
  }
);

const SETTING_TABLE = CONSTRUCTION_TABLE.setting;

export {
  CONSTRUCTION_SCHEMA_V1_SQL,
  CONSTRUCTION_SCHEMA_V2_SQL,
  CONSTRUCTION_SCHEMA_V3_SQL,
  CONSTRUCTION_SCHEMA_V4_SQL,
  CONSTRUCTION_TABLE,
  CONSTRUCTION_TABLES,
  ENGINE,
  QUANTITY_OWNERS,
  SETTING_TABLE,
};
