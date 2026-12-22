import type { DataContext } from "@handijitcom/data/sqlite";
import { replaceChildren } from "@handijitcom/engine-kit/sqlite";
import {
  fieldErrors,
  constructionError,
  measuredQty,
  totalQty,
} from "@handijitcom/engine-project-and-records";
import type { Measure } from "@handijitcom/engine-project-and-records";

import { CONSTRUCTION_TABLE } from "./schema";
import type { QUANTITY_OWNERS } from "./schema";

type QuantityOwnerType = (typeof QUANTITY_OWNERS)[number];
/** A line of a take-off as its sheet writes it. */
type QuantityInput = Measure & {
  readonly description: string;
  /** Pafta, kat, aks: where on the drawing it was measured. */
  readonly sheet: string;
  readonly floor: string;
  readonly axis: string;
};
type QuantityLine = QuantityInput & { readonly qty: number };

/** The record a take-off belongs to, by the module that keeps it. */
type QuantityOwner = {
  /** Refuses a record whose quantity may not change any more. */
  readonly open: (id: string) => void;
  /** Keeps what the take-off comes to. */
  readonly written: (id: string, qty: number) => void;
  /** Whether the deductions may be more than the measures: a correction of what was paid. */
  readonly canBeLess?: boolean;
};

type Quantities = {
  readonly own: (type: QuantityOwnerType, owner: QuantityOwner) => void;
  readonly lines: (type: QuantityOwnerType, id: string) => QuantityLine[];
  /** Writes a record's take-off whole and answers what it comes to. */
  readonly save: (
    type: QuantityOwnerType,
    id: string,
    lines: readonly QuantityInput[]
  ) => number;
  /** Gives a record another one's lines, as they are. */
  readonly copy: (type: QuantityOwnerType, from: string, to: string) => void;
};

/** The quantity take-off of the records measured line by line: an estimate's works, a measurement. */
const createQuantities = (data: DataContext): Quantities => {
  const owners = new Map<QuantityOwnerType, QuantityOwner>();
  const write = (
    owner_type: QuantityOwnerType,
    owner_id: string,
    lines: readonly QuantityLine[]
  ): void => {
    replaceChildren(
      data,
      CONSTRUCTION_TABLE.quantity_line,
      { owner_type, owner_id },
      ["sort_order"],
      lines.map((line, sort_order) => ({
        ...line,
        is_deduction: line.is_deduction ? 1 : 0,
        sort_order,
      }))
    );
  };
  const lines: Quantities["lines"] = (type, id) =>
    (
      data.db
        .prepare(
          `SELECT description, sheet, floor, axis, count, length, width, height, formula,
            is_deduction, qty FROM construction_quantity_line
            WHERE owner_type = ? AND owner_id = ? AND deleted_at IS NULL ORDER BY sort_order`
        )
        .all(type, id) as (Omit<QuantityLine, "is_deduction"> & {
        is_deduction: number;
      })[]
    ).map((row) => ({ ...row, is_deduction: row.is_deduction === 1 }));
  return {
    own: (type, owner) => {
      owners.set(type, owner);
    },
    lines,
    save: (type, id, given) => {
      // Every type a table takes has its module's say here.
      const owner = owners.get(type) as QuantityOwner;
      owner.open(id);
      const measured = given.map((line) => ({
        line,
        result: measuredQty(line),
      }));
      const problems = measured.flatMap(({ line, result }, index) =>
        "error" in result
          ? [
              {
                field: `lines.${String(index)}.${line.formula === "" ? "count" : "formula"}`,
                message: result.error,
              },
            ]
          : []
      );
      if (problems.length > 0) throw fieldErrors(problems);
      const rows = measured.map(({ line, result }) => ({
        ...line,
        qty: (result as { qty: number }).qty,
      }));
      const total = totalQty(rows);
      if (total < 0 && owner.canBeLess !== true)
        throw constructionError(
          "INVALID",
          "Düşümler ölçülerden fazla; metraj eksi olamaz."
        );
      write(type, id, rows);
      owner.written(id, total);
      return total;
    },
    copy: (type, from, to) => {
      write(type, to, lines(type, from));
    },
  };
};

export type { Quantities, QuantityOwnerType };
export { createQuantities };
