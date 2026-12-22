import { READY_LISTS } from "@handijitcom/engine-project-and-records";

import type { ConstructionWorld } from "./world";

const READY = "pricebook.ready";

/** Gives the small lists their first names, once in a file's life: what is deleted stays so. */
const writeReadyLists = ({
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

export { writeReadyLists };
