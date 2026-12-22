import {
  asPrice4,
  asQty4,
  lineAmount,
  mulDiv,
  sum,
} from "@handijitcom/decimal";

const WHOLE = 1_000_000;

type LineValue = {
  readonly is_addition: boolean;
  /** Price4. */
  readonly unit_price: number;
  /** A lump sum's share, `Ratio6`. */
  readonly weight: number;
};
/** A line of a contract's sheet. */
type ContractLine = LineValue & {
  readonly id: string;
  readonly version: number;
  readonly group_name: string;
  readonly code: string;
  readonly description: string;
  readonly unit: string;
  readonly contract_qty: number;
  readonly amount: number;
};
type ContractValue = {
  readonly kind: string;
  /** Kuruş. */
  readonly amount: number;
};

/** Whether a line is paid by its share of the contract and not by its quantity. */
const isShared = (
  { kind }: Pick<ContractValue, "kind">,
  { is_addition }: Pick<LineValue, "is_addition">
): boolean => kind === "lump_sum" && !is_addition;

/**
 * What a line comes to once `done` of it is made: a quantity (`Qty4`) at its price, or, of a lump
 * sum, a percent (`Qty4`, 50 for half) of its share.
 */
const doneAmount = (
  contract: ContractValue,
  line: LineValue,
  done: number
): number =>
  isShared(contract, line)
    ? // The product of three is past a number's whole range: a share's kuruş is rounded once.
      Number(
        (2n * BigInt(contract.amount) * BigInt(line.weight) * BigInt(done) +
          10n ** 12n) /
          (2n * 10n ** 12n)
      )
    : lineAmount(asQty4(done), asPrice4(line.unit_price));

/** What a line comes to when all of it is made. */
const lineTotal = (
  contract: ContractValue,
  line: LineValue & { readonly contract_qty: number }
): number =>
  isShared(contract, line)
    ? mulDiv(contract.amount, line.weight, WHOLE)
    : lineAmount(asQty4(line.contract_qty), asPrice4(line.unit_price));

/** The shares of amounts in their total, together exactly one: what rounding leaves is the largest's. */
const sharesOf = (amounts: readonly number[]): readonly number[] => {
  const total = sum(amounts);
  if (total === 0) return amounts.map(() => 0);
  const shares = amounts.map((amount) => mulDiv(amount, WHOLE, total));
  const largest = amounts.indexOf(Math.max(...amounts));
  return shares.map((share, index) =>
    index === largest ? share + WHOLE - sum(shares) : share
  );
};

/** The day `days` after a day. */
const dayAfter = (day: string, days: number): string =>
  new Date(Date.parse(`${day}T00:00Z`) + days * 86_400_000)
    .toISOString()
    .slice(0, 10);

/** Every month from a day's to another's, `YYYY-MM`. */
const monthsBetween = (from: string, to: string): readonly string[] => {
  const count = (day: string): number =>
    Number(day.slice(0, 4)) * 12 + Number(day.slice(5, 7)) - 1;
  const first = count(from);
  return Array.from(
    { length: Math.max(0, count(to) - first + 1) },
    (_, index) => {
      const month = first + index;
      return `${String(Math.floor(month / 12))}-${String((month % 12) + 1).padStart(2, "0")}`;
    }
  );
};

/** An index and its share in the price escalation. */
type Coefficient = {
  readonly symbol: string;
  readonly index_name: string;
  /** Ratio6. */
  readonly coef: number;
};
/** A month of the work schedule. */
type ScheduleMonth = {
  readonly month: string;
  /** Kuruş, at the contract's prices. */
  readonly planned_amount: number;
};

export type {
  Coefficient,
  ContractLine,
  ContractValue,
  LineValue,
  ScheduleMonth,
};
export { dayAfter, doneAmount, isShared, lineTotal, monthsBetween, sharesOf };
