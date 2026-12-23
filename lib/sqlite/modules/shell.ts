import type { RecordServiceRow } from "@handijitcom/engine-kit";
import {
  firstRunOps,
  operation,
  operationTable,
  searchOps,
} from "@handijitcom/engine-kit/sqlite";
import type { OperationTable } from "@handijitcom/engine-kit/sqlite";
import {
  CONTRACT,
  ESTIMATE,
  INDEX_VALUE,
  ITEM,
  MEASUREMENT,
  NEW_PRICE,
  PRICE_LIST,
} from "@handijitcom/engine-project-and-records";
import type { RecordDefinition } from "@handijitcom/engine-kit";
import { z } from "zod";

import { writeReadyLists } from "../ready-lists";
import type { ConstructionWorld } from "../world";

/** The records that say a file is in use: the ready lists alone do not. */
const OWN_RECORDS: readonly RecordDefinition[] = [
  PRICE_LIST,
  NEW_PRICE,
  INDEX_VALUE,
  ESTIMATE,
  CONTRACT,
];

/** `shell`: the first start, the opening of a day and the search in the top bar. */
const shellModule = (world: ConstructionWorld): OperationTable => {
  const { clock, data, operations, program, settings } = world;
  const rows = (
    { id, list }: Pick<RecordDefinition, "id" | "list">,
    search: string,
    limit: number
  ): readonly RecordServiceRow[] =>
    world.record(id).list({
      search,
      filters: {},
      sort: list.defaultSort,
      offset: 0,
      limit,
      // Nobody asks how many more there are.
      countLimit: limit,
    }).rows;
  return {
    ...firstRunOps(operations, {
      data,
      settings,
      hasRecords: () =>
        OWN_RECORDS.some(
          (record) =>
            program.isModuleOn(record.module) && rows(record, "", 1).length > 0
        ),
    }),
    ...operationTable(operations, "shell", {
      /** The program's opening asks for it before its first screen, the scheduler every night. */
      "shell.day.start": operation({
        input: z.object({}).optional(),
        write: true,
        run: () => {
          writeReadyLists(world);
          return { today: clock.today() };
        },
      }),
    }),
    ...searchOps(operations, {
      sources: [
        {
          module: ITEM.module,
          find: (text, limit) =>
            rows(ITEM, text, limit).map((row) => ({
              kind: ITEM.id,
              id: row.id,
              title: row["code"] as string,
              subtitle: row["description"] as string,
            })),
        },
        {
          module: ESTIMATE.module,
          find: (text, limit) =>
            rows(ESTIMATE, text, limit).map((row) => ({
              kind: ESTIMATE.id,
              id: row.id,
              title: `${row["code"] as string}, ${String(row["revision"])}. revizyon`,
              subtitle: row["name"] as string,
            })),
        },
        {
          module: CONTRACT.module,
          find: (text, limit) =>
            rows(CONTRACT, text, limit).map((row) => ({
              kind: CONTRACT.id,
              id: row.id,
              title: row["title"] as string,
              subtitle: row["code"] as string,
            })),
        },
        {
          module: MEASUREMENT.module,
          find: (text, limit) =>
            rows(MEASUREMENT, text, limit).map((row) => ({
              kind: MEASUREMENT.id,
              id: row.id,
              title: row["code"] as string,
              subtitle: `${row["line_code"] as string} ${row["line_description"] as string}`,
            })),
        },
      ],
    }),
  };
};

export { shellModule };
