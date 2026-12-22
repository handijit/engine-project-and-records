import { SAMPLE_CHANNELS } from "@handijitcom/engine-kit";
import { moduleTables, sampleOps } from "@handijitcom/engine-kit/sqlite";
import type {
  OperationTable,
  SampleScript,
} from "@handijitcom/engine-kit/sqlite";

import { CONSTRUCTION_MIGRATION_CHAIN } from "../chain";
import { writeReadyLists } from "../ready-lists";
import type { ConstructionWorld } from "../world";

/** `sample`: the sector's sample through the engine's own operations, removed row by row. */
const sampleModule = (
  world: ConstructionWorld,
  script: SampleScript
): OperationTable => {
  const { clock, context, data, operations, ops, undo } = world;
  const sample = sampleOps(operations, {
    data,
    script,
    ops,
    registry: moduleTables(CONSTRUCTION_MIGRATION_CHAIN),
    clock,
    undo,
    // A new unit price stays with its analysis.
    keep: { parts: [["construction_analysis_line", "item_id"]] },
  });
  const load = sample[SAMPLE_CHANNELS.load] as OperationTable[string];
  return {
    ...sample,
    [SAMPLE_CHANNELS.load]: (input) => {
      // The small lists are the business's own: they stay when the sample goes.
      context.transaction(() => writeReadyLists(world));
      return load(input);
    },
  };
};

export { sampleModule };
