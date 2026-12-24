import { operation, operationTable } from "@handijitcom/engine-kit/sqlite";
import type { OperationTable } from "@handijitcom/engine-kit/sqlite";
import { z } from "zod";

import { QUANTITY_OWNERS } from "../schema";
import type { ConstructionWorld } from "../world";

const owner = z.object({
  type: z.enum(QUANTITY_OWNERS),
  id: z.string(),
});
const place = z.string().trim().max(60).default("");
const measure = z.number().int().nonnegative().nullable().default(null);
/** A take-off's lines as they are typed. */
const takeOffLines = z
  .array(
    z.object({
      description: z.string().trim().max(300).default(""),
      sheet: place,
      floor: place,
      axis: place,
      count: measure,
      length: measure,
      width: measure,
      height: measure,
      formula: z.string().trim().max(500).default(""),
      is_deduction: z.boolean().default(false),
    })
  )
  .max(2_000);

/** `quantity`: the take-off of a record, read and written whole. */
const quantityModule = ({
  operations,
  quantities,
}: ConstructionWorld): OperationTable =>
  operationTable(operations, "quantity", {
    "quantity.get": operation({
      input: owner,
      run: ({ id, type }) => quantities.lines(type, id),
    }),
    "quantity.save": operation({
      input: z.object({ owner, lines: takeOffLines }),
      undo: "Metraj kaydedildi",
      run: ({ lines, owner: { id, type } }) => ({
        qty: quantities.save(type, id, lines),
      }),
    }),
  });

export { quantityModule, takeOffLines };
