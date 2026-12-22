import {
  asKurus,
  asPct2,
  asPrice4,
  asQty4,
  lineAmount,
  percentOf,
  sum,
} from "@handijitcom/decimal";

/** A line of an analysis: how much of a priced item one unit of the work takes. */
type AnalysisLine = {
  /** Qty4. */
  readonly qty: number;
  /** Price4, without VAT. */
  readonly price: number;
};

type AnalysisPrice = {
  /** Each line's amount in kuruş, in the lines' order. */
  readonly amounts: readonly number[];
  /** What the lines come to, in kuruş. */
  readonly subtotal: number;
  /** The contractor's profit and overhead, in kuruş. */
  readonly overhead: number;
  /** The unit price, in Price4. */
  readonly unitPrice: number;
};

/**
 * The unit price an analysis gives: every line rounded to the kuruş, their sum, and the profit and
 * overhead over it (engine document section 0: totals are of rounded lines).
 */
const analysisPrice = (
  lines: readonly AnalysisLine[],
  overheadRate: number
): AnalysisPrice => {
  const amounts = lines.map(({ price, qty }) =>
    lineAmount(asQty4(qty), asPrice4(price))
  );
  const subtotal = asKurus(sum(amounts));
  const overhead = percentOf(subtotal, asPct2(overheadRate));
  return {
    amounts,
    subtotal,
    overhead,
    unitPrice: sum([subtotal, overhead]) * 100,
  };
};

export type { AnalysisLine, AnalysisPrice };
export { analysisPrice };
