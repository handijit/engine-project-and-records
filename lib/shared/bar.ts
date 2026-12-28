import { CONTRACT } from "./records/contract";
import { PAYMENT } from "./records/payment";

/**
 * The figures of the bottom bar: each counts the rows of the list it opens, by that list's own
 * filters. The last two are what is left in it: the money to come and the money to pay.
 */
const BAR_LISTS = Object.freeze({
  running: { record: CONTRACT, filters: { status: ["active"] } },
  waiting: { record: PAYMENT, filters: { status: ["draft", "calculated"] } },
  receivable: { record: PAYMENT, filters: { money: ["receivable"] } },
  payable: { record: PAYMENT, filters: { money: ["payable"] } },
} as const);
type BarFigure = keyof typeof BAR_LISTS;

export type { BarFigure };
export { BAR_LISTS };
