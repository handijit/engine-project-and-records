import { CONTRACT } from "./records/contract";
import { PAYMENT } from "./records/payment";

/**
 * The figures of the bottom bar: each counts the rows of the list it opens, by that list's own
 * filters. What is still to be paid or taken is not among them: the engine keeps no payments.
 */
const BAR_LISTS = Object.freeze({
  running: { record: CONTRACT, filters: { status: ["active"] } },
  waiting: { record: PAYMENT, filters: { status: ["draft", "calculated"] } },
} as const);
type BarFigure = keyof typeof BAR_LISTS;

export type { BarFigure };
export { BAR_LISTS };
