import { createStore } from "@handijitcom/data/sqlite";
import {
  READY_DEDUCTIONS,
  READY_LISTS,
} from "@handijitcom/engine-project-and-records";

import { CONSTRUCTION_TABLE } from "./schema";
import type { ConstructionWorld } from "./world";

const READY = "pricebook.ready";

/** Gives the small lists their first names, once in a file's life: what is deleted stays so. */
const writeLists = ({
  program,
  record,
  settings,
}: Pick<ConstructionWorld, "program" | "record" | "settings">): void => {
  const { value, version } = settings.entry(READY);
  if (value === true || !program.isModuleOn("pricebook")) return;
  for (const [kind, names] of Object.entries(READY_LISTS)) {
    const list = record(kind);
    for (const name of names)
      if (list.find?.("name", name)?.length === 0)
        list.save({ id: null, version: null, values: { name } }, null);
  }
  settings.save(READY, true, version ?? undefined);
};

/** Gives the deduction templates their legal suggestions, once in a file's life. */
const writeDeductions = ({
  data,
  program,
  settings,
}: Pick<ConstructionWorld, "data" | "program" | "settings">): void => {
  const { value, version } = settings.entry("contract.ready");
  if (value === true || !program.isModuleOn("contract")) return;
  const store = createStore(data, CONSTRUCTION_TABLE.deduction_template);
  for (const [template, rows] of Object.entries(READY_DEDUCTIONS))
    rows.forEach((row, sort_order) =>
      store.insert({ ...row, template, sort_order })
    );
  settings.save("contract.ready", true, version ?? undefined);
};

/** What a new file starts with; each once, and the business's own from then on. */
const writeReadyLists = (world: ConstructionWorld): void => {
  writeLists(world);
  writeDeductions(world);
};

export { writeReadyLists };
