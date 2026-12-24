import { sum } from "@handijitcom/decimal";

import { doneAmount, isShared } from "./contract";
import type { ContractLine, ContractValue } from "./contract";

/** An approved measurement as the green ledger lists it under its line. */
type LedgerEntry = {
  readonly id: string;
  readonly code: string;
  readonly measured_on: string;
  /** Qty4: a quantity, or a lump sum's percent made until that day. */
  readonly qty: number;
  /** Qty4: what it adds to those before it; the parts of a period come to its figure. */
  readonly part: number;
  /** The subcontract that did it, when it is not the ledger's own. */
  readonly subcontract: string | null;
  /** Whether an approved payment has it already: it is in the earlier column. */
  readonly is_paid: boolean;
};

/** What was made of a line (`Qty4`): before, in this period and altogether. */
type Progress = {
  readonly prev: number;
  readonly period: number;
  readonly cum: number;
};

/** A line of the green ledger. */
type LedgerLine = ContractLine &
  Progress & { readonly measurements: readonly LedgerEntry[] };

/**
 * What the measurements add to what was paid before: quantities add up; a lump sum's percents each
 * say all that is made until their day, so the furthest one counts and it never goes back.
 */
const progressOf = (
  contract: Pick<ContractValue, "kind">,
  line: Pick<ContractLine, "is_addition">,
  prev: number,
  entries: readonly Pick<LedgerEntry, "is_paid" | "qty">[]
): Progress => {
  const fresh = entries.filter(({ is_paid }) => !is_paid);
  const cum = isShared(contract, line)
    ? Math.max(prev, ...fresh.map(({ qty }) => qty))
    : prev + sum(fresh.map(({ qty }) => qty));
  return { prev, period: cum - prev, cum };
};

/**
 * What each measurement adds: a quantity all of itself, a lump sum's percent only what it goes
 * beyond the one before it. What is not paid yet starts from what was (`prev`).
 */
const partsOf = (
  contract: Pick<ContractValue, "kind">,
  line: Pick<ContractLine, "is_addition">,
  prev: number,
  entries: readonly Pick<LedgerEntry, "is_paid" | "qty">[]
): readonly number[] => {
  if (!isShared(contract, line)) return entries.map(({ qty }) => qty);
  const made = { paid: 0, fresh: prev };
  return entries.map(({ is_paid, qty }) => {
    const side = is_paid ? "paid" : "fresh";
    const before = made[side];
    made[side] = Math.max(before, qty);
    return made[side] - before;
  });
};

/**
 * The work of a period (kuruş) over its months, by the days it was measured on; what was measured
 * before the period is its first month's. The months come to `work` exactly.
 */
const workByMonth = (
  contract: ContractValue,
  lines: readonly LedgerLine[],
  months: readonly string[],
  work: number
): readonly number[] => {
  const works = months.map(() => 0);
  const add = (month: string, amount: number): void => {
    const index = Math.max(0, months.indexOf(month));
    works[index] = (works[index] as number) + amount;
  };
  for (const line of lines) {
    let made = line.prev;
    for (const { is_paid, measured_on, qty } of line.measurements) {
      if (is_paid) continue;
      const next = isShared(contract, line) ? Math.max(made, qty) : made + qty;
      add(
        measured_on.slice(0, 7),
        doneAmount(contract, line, next) - doneAmount(contract, line, made)
      );
      made = next;
    }
  }
  // An opening's printed total may differ from its lines by their roundings.
  add(months.at(-1) as string, work - sum(works));
  return works;
};

export type { LedgerEntry, LedgerLine, Progress };
export { partsOf, progressOf, workByMonth };
