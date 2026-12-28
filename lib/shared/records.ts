import type { RecordDefinition } from "@handijitcom/engine-kit";

import {
  CONTRACT,
  CONTRACT_LINE,
  DEDUCTION,
  DEDUCTION_TEMPLATE,
} from "./records/contract";
import { ESTIMATE, ESTIMATE_LINE } from "./records/estimate";
import { MEASUREMENT } from "./records/measurement";
import { PRICE_SOURCE, UNIT, WORK_GROUP } from "./records/lists";
import { FIRM } from "./records/party";
import { OBJECTION, PAYMENT, RECEIPT } from "./records/payment";
import { INDEX_VALUE, ITEM, NEW_PRICE, PRICE_LIST } from "./records/pricebook";

/** The records engine-kit keeps itself (their tables come from the definition). */
const RECORDS: readonly RecordDefinition[] = Object.freeze([]);

/** The records a domain package or the engine's own service keeps (`serviceRecordOps`). */
const SERVICE_RECORDS: readonly RecordDefinition[] = Object.freeze([
  UNIT,
  WORK_GROUP,
  PRICE_SOURCE,
  PRICE_LIST,
  ITEM,
  NEW_PRICE,
  INDEX_VALUE,
  ESTIMATE,
  ESTIMATE_LINE,
  FIRM,
  DEDUCTION_TEMPLATE,
  CONTRACT,
  CONTRACT_LINE,
  DEDUCTION,
  MEASUREMENT,
  PAYMENT,
  RECEIPT,
  OBJECTION,
]);

/** Every record, in the order the export and the import list them. */
const ALL_RECORDS: readonly RecordDefinition[] = Object.freeze([
  ...RECORDS,
  ...SERVICE_RECORDS,
]);

/** Whether a record goes into the Excel export; one that declares no columns stays out. */
const isExported = (record: Pick<RecordDefinition, "export">): boolean =>
  typeof record.export === "object";

/** Whether a spreadsheet can bring the record in. */
const isImported = (record: Pick<RecordDefinition, "import">): boolean =>
  typeof record.import === "object";

export { ALL_RECORDS, isExported, isImported, RECORDS, SERVICE_RECORDS };
