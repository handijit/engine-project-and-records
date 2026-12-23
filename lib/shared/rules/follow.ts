import { doneAmount, isShared, monthsBetween } from "./contract";
import type { ContractValue, ScheduleMonth } from "./contract";
import type { LedgerLine } from "./ledger";

/** What was paid before the program: what its lines had come to, and the total printed on it. */
type OpeningWork = {
  readonly period_end: string;
  readonly amount: number;
  /** `Qty4` by the line. */
  readonly done: ReadonlyMap<string, number>;
};

/** A month of a contract beside its work schedule, kuruş at the contract's prices. */
type VarianceMonth = {
  /** `YYYY-MM`. */
  readonly month: string;
  readonly planned: number;
  readonly planned_total: number;
  /** None for a month that is not here yet, as the two after it. */
  readonly actual: number | null;
  readonly actual_total: number | null;
  /** How far the work is ahead of the schedule; a minus is behind it. */
  readonly variance: number | null;
};

/** What was made month by month, by the days it was measured on. */
const workByMonths = (
  contract: ContractValue,
  lines: readonly LedgerLine[],
  opening: OpeningWork | null
): ReadonlyMap<string, number> => {
  const works = new Map<string, number>();
  const add = (day: string, amount: number): void => {
    const month = day.slice(0, 7);
    works.set(month, (works.get(month) ?? 0) + amount);
  };
  if (opening !== null) add(opening.period_end, opening.amount);
  for (const line of lines) {
    let made = opening?.done.get(line.id) ?? 0;
    for (const { measured_on, qty } of line.measurements) {
      const next = isShared(contract, line) ? Math.max(made, qty) : made + qty;
      add(
        measured_on,
        doneAmount(contract, line, next) - doneAmount(contract, line, made)
      );
      made = next;
    }
  }
  return works;
};

/** The schedule beside the work, from the first month of either to the last. */
const scheduleVariance = (
  planned: readonly ScheduleMonth[],
  works: ReadonlyMap<string, number>,
  /** The month that is now. */
  now: string
): readonly VarianceMonth[] => {
  const plan = new Map(
    planned.map(({ month, planned_amount }) => [month, planned_amount])
  );
  const known = [...plan.keys(), ...works.keys()].toSorted();
  let planned_total = 0;
  let actual_total = 0;
  return (
    known.length === 0
      ? []
      : monthsBetween(
          `${known[0] as string}-01`,
          `${known.at(-1) as string}-01`
        )
  ).map((month) => {
    const own = plan.get(month) ?? 0;
    const actual = works.get(month) ?? 0;
    planned_total += own;
    actual_total += actual;
    const isKnown = month <= now;
    return {
      month,
      planned: own,
      planned_total,
      actual: isKnown ? actual : null,
      actual_total: isKnown ? actual_total : null,
      variance: isKnown ? actual_total - planned_total : null,
    };
  });
};

/** What one subcontract has come to of a main contract's line. */
type SubProgress = {
  readonly contract: string;
  /** The subcontractor's. */
  readonly name: string;
  readonly cum: number;
  readonly amount: number;
};
/** A main contract's line beside what its subcontracts say they made of it. */
type SubCompareRow = {
  readonly id: string;
  readonly group_name: string;
  readonly code: string;
  readonly description: string;
  readonly unit: string;
  readonly main_cum: number;
  readonly main_amount: number;
  readonly subs: readonly SubProgress[];
  readonly sub_cum: number;
  readonly sub_amount: number;
  /** How much the subcontracts are past the main contract; none is zero. */
  readonly over: number;
};

export type { OpeningWork, SubCompareRow, SubProgress, VarianceMonth };
export { scheduleVariance, workByMonths };
