import { operation, operationTable } from "@handijitcom/engine-kit/sqlite";
import type { OperationTable } from "@handijitcom/engine-kit/sqlite";
import { z } from "zod";

import { ledgerOf } from "../ledger";
import { registerLedgerOutput } from "../outputs/measurement";
import type { ConstructionWorld } from "../world";

/** `ledger`: the green ledger, worked out of the approved measurements at every reading. */
const ledgerModule = (world: ConstructionWorld): OperationTable => {
  registerLedgerOutput(world);
  return operationTable(world.operations, "ledger", {
    "ledger.build": operation({
      input: z.object({ contract: z.string(), until: z.iso.date() }),
      run: ({ contract, until }) => ledgerOf(world, contract, until),
    }),
  });
};

export { ledgerModule };
