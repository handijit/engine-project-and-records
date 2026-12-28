import { sum } from "@handijitcom/decimal";

/** A line of an estimate as two of them are compared. */
type ComparedLine = {
  readonly code: string;
  readonly description: string;
  readonly unit: string;
  /** Qty4. */
  readonly qty: number;
  /** Price4. */
  readonly unit_price: number;
  /** Kuruş. */
  readonly amount: number;
};
type ComparedSide = {
  readonly qty: number;
  /** None when the item stands with more than one price. */
  readonly unitPrice: number | null;
  readonly amount: number;
};
/** An item in two estimates; a side is null where the item is not. */
type ItemDifference = Pick<ComparedLine, "code" | "description" | "unit"> & {
  readonly before: ComparedSide | null;
  readonly after: ComparedSide | null;
  readonly qtyDifference: number;
  readonly amountDifference: number;
};

/** A row of an estimate's sheet. */
type SheetLine = ComparedLine & {
  readonly id: string;
  readonly version: number;
  readonly group_name: string;
  readonly item: string;
  readonly measure_count: number;
  /** The work is of the firm's own list, not of an official one. */
  readonly is_own: boolean;
};
/** An estimate's lines in their order, and what each work group comes to. */
type EstimateSheet = {
  readonly lines: readonly SheetLine[];
  readonly groups: readonly { readonly name: string; readonly total: number }[];
  readonly total: number;
};

const sideOf = (lines: readonly ComparedLine[]): ComparedSide | null => {
  const [first] = lines;
  if (first === undefined) return null;
  return {
    qty: sum(lines.map(({ qty }) => qty)),
    unitPrice: lines.every(({ unit_price }) => unit_price === first.unit_price)
      ? first.unit_price
      : null,
    amount: sum(lines.map(({ amount }) => amount)),
  };
};

const byCode = (
  lines: readonly ComparedLine[]
): ReadonlyMap<string, readonly ComparedLine[]> => {
  const groups = new Map<string, ComparedLine[]>();
  for (const line of lines) {
    const group = groups.get(line.code);
    if (group === undefined) groups.set(line.code, [line]);
    else group.push(line);
  }
  return groups;
};

/** Two estimates item by item (by its number, whatever list it came from), in their order. */
const compareEstimates = (
  before: readonly ComparedLine[],
  after: readonly ComparedLine[]
): readonly ItemDifference[] => {
  const items = new Map(
    [...before, ...after].map((line) => [line.code, line] as const)
  );
  const [oldLines, newLines] = [byCode(before), byCode(after)];
  return [...items.values()].map(({ code, description, unit }) => {
    const old = sideOf(oldLines.get(code) ?? []);
    const now = sideOf(newLines.get(code) ?? []);
    return {
      code,
      description,
      unit,
      before: old,
      after: now,
      qtyDifference: (now?.qty ?? 0) - (old?.qty ?? 0),
      amountDifference: (now?.amount ?? 0) - (old?.amount ?? 0),
    };
  });
};

export type {
  ComparedLine,
  ComparedSide,
  EstimateSheet,
  ItemDifference,
  SheetLine,
};
export { compareEstimates };
