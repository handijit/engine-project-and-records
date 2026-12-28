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
    keep: {
      parts: [
        ["construction_analysis_line", "item_id"],
        ["construction_estimate_line", "estimate_id"],
        ["construction_quantity_line", "owner_id"],
        ["construction_contract_line", "contract_id"],
        ["construction_deduction_def", "contract_id"],
        ["construction_escalation_coef", "contract_id"],
        ["construction_schedule", "contract_id"],
        ["construction_measurement", "contract_id"],
        ["construction_payment", "contract_id"],
        ["construction_payment_line", "payment_id"],
        ["construction_payment_deduction", "payment_id"],
        ["construction_payment_escalation", "payment_id"],
        ["construction_payment_receipt", "payment_id"],
        ["construction_objection", "payment_id"],
      ],
    },
  });
  const load = sample[SAMPLE_CHANNELS.load] as OperationTable[string];
  return {
    ...sample,
    [SAMPLE_CHANNELS.load]: (input) => {
      // The small lists and the templates are the business's own: they stay when the sample goes.
      context.transaction(() => writeReadyLists(world));
      return load(input);
    },
  };
};

export { sampleModule };
