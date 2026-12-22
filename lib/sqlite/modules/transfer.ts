import {
  ALL_RECORDS,
  isExported,
  isImported,
} from "@handijitcom/engine-project-and-records";
import { transferOps } from "@handijitcom/engine-kit/sqlite";
import type { OperationTable } from "@handijitcom/engine-kit/sqlite";

import type { ConstructionWorld } from "../world";

/** `transfer`: the records as one Excel file, and those a spreadsheet brings in. */
const transferModule = ({
  context,
  operations,
  ops,
  program,
}: ConstructionWorld): OperationTable =>
  transferOps(operations, {
    exports: ALL_RECORDS.filter(isExported),
    imports: ALL_RECORDS.filter(isImported),
    ops,
    journal: context.journal,
    term: program.term,
  });

export { transferModule };
