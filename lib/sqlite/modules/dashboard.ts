import { operation, operationTable } from "@handijitcom/engine-kit/sqlite";
import type { OperationTable } from "@handijitcom/engine-kit/sqlite";
import { BAR_LISTS } from "@handijitcom/engine-project-and-records";
import type { BarFigure } from "@handijitcom/engine-project-and-records";
import { reportOutput } from "@handijitcom/report/print";
import {
  createReportOperations,
  registerReportFunctions,
} from "@handijitcom/report/sqlite";
import { z } from "zod";

import { constructionReports, REPORT_GROUPS } from "../reports";
import { todayOf } from "../today";
import type { ConstructionWorld } from "../world";

/** `dashboard`: Bugün, and Raporlar, each report as a page, a printout and an Excel file. */
const dashboardModule = (world: ConstructionWorld): OperationTable => {
  const { clock, db, operations, outputs, program, record } = world;
  registerReportFunctions(db.raw);
  const reports = createReportOperations({
    db: db.raw,
    // Read at every call: the choices of a filter are the records there are.
    definitions: () => constructionReports(world),
    groups: REPORT_GROUPS,
    isModuleOn: program.isModuleOn,
    today: clock.today,
    now: clock.now,
  });
  outputs.register(reportOutput(reports));
  return operationTable(operations, "dashboard", {
    ...reports.operations,
    "dashboard.today": operation({
      input: z.object({}).default({}),
      run: () => todayOf(world),
    }),
    /** What the bottom bar says: as many as the list it opens has, or the total under it. */
    "dashboard.bar": operation({
      input: z.object({}).default({}),
      run: () =>
        Object.fromEntries(
          Object.entries(BAR_LISTS).map(
            ([id, { filters, record: of, ...by }]) => {
              const query = {
                search: "",
                filters,
                sort: of.list.defaultSort,
                offset: 0,
                limit: 1,
              };
              const list = record(of.id);
              return [
                id,
                "sum" in by
                  ? list.totals?.(query).sums[by.sum]
                  : list.list(query).total,
              ];
            }
          )
        ) as Readonly<Record<BarFigure, number>>,
    }),
  });
};

export { dashboardModule };
