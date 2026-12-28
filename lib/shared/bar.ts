import { CONTRACT } from "./records/contract";
import { PAYMENT } from "./records/payment";

const OURS = { status: ["approved"], side: ["ours"] } as const;
const SUBCONTRACT = { status: ["approved"], side: ["subcontract"] } as const;

/**
 * The figures of the bottom bar, each of the list it opens, by that list's own filters: how many
 * rows it has, or with `sum` what the total under it says.
 */
const BAR_LISTS = Object.freeze({
  running: { record: CONTRACT, filters: { status: ["active"] } },
  waiting: { record: PAYMENT, filters: { status: ["draft", "calculated"] } },
  total: { record: PAYMENT, filters: OURS, sum: "payable" },
  received: { record: PAYMENT, filters: OURS, sum: "received" },
  left: { record: PAYMENT, filters: OURS, sum: "left" },
  subPaid: { record: PAYMENT, filters: SUBCONTRACT, sum: "received" },
  subLeft: { record: PAYMENT, filters: SUBCONTRACT, sum: "left" },
} as const);
type BarFigure = keyof typeof BAR_LISTS;

export type { BarFigure };
export { BAR_LISTS };
