import { divideRounded, sum } from "@handijitcom/decimal";
import { compileFormula, evaluateFormula } from "@handijitcom/formula";

/** A line of a quantity take-off as it is measured; the four measures are `Qty4`. */
type Measure = {
  readonly count: number | null;
  readonly length: number | null;
  readonly width: number | null;
  readonly height: number | null;
  /** The user's own formula over the four; empty: their product. */
  readonly formula: string;
  /** Whether the line is taken off (a door out of a wall). */
  readonly is_deduction: boolean;
};

/** What a line comes to without its sign, in `Qty4`, or why it cannot be worked out. */
type MeasuredQty = { readonly qty: number } | { readonly error: string };

const SCALE = 4;
const DIMENSION = { type: "number", scale: SCALE, nullable: true } as const;
/** The measures by the names a formula calls them. */
const FORMULA_NAMES = Object.freeze({
  ADET: "count",
  BOY: "length",
  EN: "width",
  YÜKSEKLİK: "height",
} as const);
const TOO_LARGE = "Sonuç çok büyük; ölçüleri kontrol edin.";

const byFormula = ({ formula, ...measure }: Measure): MeasuredQty => {
  const compiled = compileFormula(formula, {
    variables: Object.fromEntries(
      Object.keys(FORMULA_NAMES).map((name) => [name, DIMENSION])
    ),
    result: { type: "number", scale: SCALE },
  });
  if (!compiled.ok)
    return { error: compiled.issues.map(({ message }) => message).join(" ") };
  const result = evaluateFormula(
    compiled.formula,
    Object.fromEntries(
      Object.entries(FORMULA_NAMES).map(([name, field]) => [
        name,
        measure[field],
      ])
    )
  );
  if (!result.ok) return { error: result.issue.message };
  if (result.value === null)
    return { error: "Formülde geçen ölçülerden biri boş." };
  return result.value < 0
    ? { error: "Sonuç eksi çıkıyor; çıkarılacak satırı düşüm yapın." }
    : { qty: result.value };
};

/**
 * A line's quantity: its formula, or the product of the measures it has, rounded once. A line
 * without either is a heading and comes to nothing.
 */
const measuredQty = (line: Measure): MeasuredQty => {
  if (line.formula.trim() !== "") return byFormula(line);
  const given = [line.count, line.length, line.width, line.height].filter(
    (value) => value !== null
  );
  if (given.length === 0) return { qty: 0 };
  const qty = divideRounded(
    given.reduce((product, value) => product * BigInt(value), 1n),
    10n ** BigInt(SCALE * (given.length - 1))
  );
  return qty > BigInt(Number.MAX_SAFE_INTEGER)
    ? { error: TOO_LARGE }
    : { qty: Number(qty) };
};

/** What the lines come to, those taken off with a minus. */
const totalQty = (
  lines: readonly { readonly qty: number; readonly is_deduction: boolean }[]
): number =>
  sum(lines.map(({ is_deduction, qty }) => (is_deduction ? -qty : qty)));

export type { Measure, MeasuredQty };
export { FORMULA_NAMES, measuredQty, totalQty };
