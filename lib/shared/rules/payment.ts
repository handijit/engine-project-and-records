import { allocate, divideRounded, mulDiv, sum } from "@handijitcom/decimal";

import type { PaymentKind, PaymentState } from "../records/payment";
import type { Coefficient, ContractLine } from "./contract";
import type { DeductionBase, DeductionKind } from "./deduction";
import type { Progress } from "./ledger";
import { timesShares } from "./shares";

/** A share or a `Pn` of one, `Ratio6`. */
const WHOLE = 1_000_000;

/** The work of one month as the price difference is worked out of it. */
type WorkMonth = {
  /** `YYYY-MM`. */
  readonly month: string;
  /** The month whose indices count: the work's own unless the user says another. */
  readonly index_month: string;
  /** What was made in it at the contract's prices (`An`), kuruş. */
  readonly work: number;
  /** The advance taken back out of it, kuruş. */
  readonly advance: number;
  /** `Ratio6`; none while an index is unknown and the difference is put off. */
  readonly pn: number | null;
};

/** The indices a `Pn` could not be worked out for. */
type MissingIndex = { readonly index_name: string; readonly month: string };

/**
 * `Pn = Σ coefficient × (index of the month / index of the base month)`, `Ratio6`, rounded once;
 * or the index values that are not written yet.
 */
const pnOf = (
  coefficients: readonly Coefficient[],
  valueOf: (index: string, month: string) => number | null,
  base: string,
  month: string
): { readonly pn: number } | { readonly missing: readonly MissingIndex[] } => {
  const missing: MissingIndex[] = [];
  const need = (index_name: string, of: string): bigint => {
    const value = valueOf(index_name, of);
    if (value === null) missing.push({ index_name, month: of });
    return BigInt(value ?? 1);
  };
  // Σ over one denominator, so the fractions are never rounded one by one.
  let top = 0n;
  let bottom = 1n;
  for (const { coef, index_name } of coefficients) {
    const first = need(index_name, base);
    const now = need(index_name, month);
    top = top * first + BigInt(coef) * now * bottom;
    bottom *= first;
  }
  return missing.length > 0
    ? { missing }
    : { pn: Number(divideRounded(top, bottom)) };
};

/**
 * A month's price difference: `(An − advance) × B × (Pn − 1)`. The advance taken back is out of it
 * unless prices fell (`Pn` under one).
 */
const escalationOf = (
  { advance, work }: Pick<WorkMonth, "advance" | "work">,
  b: number,
  pn: number
): number =>
  timesShares(
    pn < WHOLE || work <= 0 ? work : Math.max(0, work - advance),
    b,
    pn - WHOLE
  );

/** How much of the advance a payment takes back: by its rate, never past what is left. */
const advanceOf = ({
  isAll,
  left,
  rate,
  work,
}: {
  /** The last interim payment and the final one take back all that is left. */
  readonly isAll: boolean;
  readonly left: number;
  readonly rate: number;
  readonly work: number;
}): number =>
  isAll ? left : Math.min(left, Math.max(0, timesShares(work, rate)));

/** An amount over the months in proportion to their work; all of it on the last when none has any. */
const overMonths = (
  amount: number,
  works: readonly number[]
): readonly number[] => {
  const weights = works.map((work) => Math.max(0, work));
  return sum(weights) === 0
    ? works.map((_, index) => (index === works.length - 1 ? amount : 0))
    : allocate(amount, weights, "largestShare");
};

/** A, B … as the payment's report says them, kuruş. */
type PaymentTotals = {
  /** Work made so far at the contract's prices. */
  readonly a: number;
  /** The price difference so far. */
  readonly b: number;
  readonly c: number;
  /** The payment before. */
  readonly d: number;
  readonly e: number;
  /** VAT. */
  readonly f: number;
  readonly g: number;
  /** The deductions. */
  readonly h: number;
  readonly payable: number;
};

/** What the deductions of a payment are taken of. */
type PaymentFigures = Pick<PaymentTotals, "e" | "f"> & {
  /** This period's work at the contract's prices. */
  readonly work: number;
  /** The same at the period's prices (`An × Pn`). */
  readonly escalated: number;
  /** This period's price difference. */
  readonly escalation: number;
  /** This period's work beyond the contract. */
  readonly addition: number;
};

/** What a deduction's rate is taken of in a payment; never a minus. */
const baseAmount = (
  base: DeductionBase,
  { addition, e, escalated, escalation, f, work }: PaymentFigures,
  entered: number
): number =>
  Math.max(
    0,
    {
      this_payment: e,
      vat: f,
      period_work: work,
      period_work_escalated: escalated,
      period_escalation: escalation,
      addition,
      // What the user writes is at the contract's prices; it goes up as the period's work did.
      finished_work: work > 0 ? mulDiv(entered, escalated, work) : entered,
      manual: entered,
    }[base]
  );

/** A deduction the user writes into one payment, by its kind. */
const EXTRA_KINDS = Object.freeze([
  "sgk",
  "tax_debt",
  "employer_debt",
  "penalty",
  "other",
  "refund",
] as const satisfies readonly DeductionKind[]);
type ExtraKind = (typeof EXTRA_KINDS)[number];

/** A payment's own totals out of the work so far, the price difference and the payment before. */
const totalsOf = ({
  a,
  before,
  escalation,
  vatRate,
}: {
  readonly a: number;
  readonly before: Pick<PaymentTotals, "b" | "c">;
  readonly escalation: number;
  /** Pct2. */
  readonly vatRate: number;
}): Omit<PaymentTotals, "h" | "payable"> => {
  const b = before.b + escalation;
  const c = a + b;
  const e = c - before.c;
  const f = mulDiv(e, vatRate, 10_000);
  return { a, b, c, d: before.c, e, f, g: e + f };
};

/** A month's price difference as a payment keeps it. */
type EscalationRow = {
  readonly work_month: string;
  readonly index_month: string;
  readonly work_amount: number;
  /** What the measurements said the month's work was when the row was kept. */
  readonly measured_amount: number | null;
  readonly advance_amount: number;
  /** The contract's B as the row was worked out with it. */
  readonly b: number;
  readonly pn: number | null;
  readonly amount: number | null;
  readonly status: "calculated" | "deferred";
  /** The row put off earlier that this one pays. */
  readonly settles_id: string | null;
};
/** A deduction as a payment keeps it. */
type DeductionAmount = {
  readonly deduction_def_id: string | null;
  readonly kind: DeductionKind;
  readonly label: string;
  readonly entered_amount: number | null;
  readonly base_amount: number | null;
  readonly rate: number | null;
  readonly amount: number;
  readonly note: string;
  readonly refund_of: string;
};

/** What to look at before a payment is approved; an `error` stops it. */
type PaymentCheck = {
  readonly level: "error" | "warning";
  readonly code: string;
  readonly text: string;
};

/** A payment's row, as its record reads it. */
type PaymentRow = PaymentTotals & {
  readonly id: string;
  readonly version: number;
  readonly contract: string;
  readonly contract_name: string;
  readonly contract_code: string;
  readonly contract_role: "main" | "subcontract";
  readonly no: number;
  readonly kind: PaymentKind;
  readonly is_last_interim: boolean;
  /** What was paid before the program, as one payment. */
  readonly is_opening: boolean;
  readonly is_objected: boolean;
  readonly period_start: string;
  readonly period_end: string;
  readonly status: PaymentState;
  readonly approved_at: string | null;
  /** How many times its approval was taken back. */
  readonly reopened: number;
  /** The other side's name and phone; none when the contract names nobody. */
  readonly party: string | null;
  readonly phone: string | null;
  /** The firm itself pays it: a subcontractor's. */
  readonly is_owed: boolean;
  /** What came of it, or was paid for it. */
  readonly received: number;
  /** What is still to come or to be paid, below zero when more came; null: nothing is waited for. */
  readonly left: number | null;
};

/** A line of the works done, with its quantities (`Qty4`, a lump sum's percents) and amounts. */
type PaymentLine = Pick<
  ContractLine,
  | "code"
  | "contract_qty"
  | "description"
  | "group_name"
  | "id"
  | "is_addition"
  | "unit"
  | "unit_price"
> &
  Progress & {
    readonly contract_amount: number;
    readonly is_shared: boolean;
    readonly prev_amount: number;
    readonly cum_amount: number;
  };

/** A payment whole, as its page and its papers read it. */
type PaymentSheet = {
  /** Its record; an open one's status is of the sheet, not of what was kept last. */
  readonly payment: PaymentRow;
  readonly totals: PaymentTotals;
  readonly lines: readonly PaymentLine[];
  readonly escalation: readonly EscalationRow[];
  readonly deductions: readonly DeductionAmount[];
  readonly checks: readonly PaymentCheck[];
  readonly missing: readonly MissingIndex[];
  /** The contract's deductions nobody has confirmed yet: the approval asks for them once. */
  readonly unconfirmed: readonly {
    readonly label: string;
    readonly rate: number | null;
  }[];
  /** What is kept of an open payment is older than this sheet (`payment.refresh`). */
  readonly is_stale: boolean;
  /** What each deduction still keeps back; a refund is out of it. */
  readonly withheld: readonly {
    readonly label: string;
    readonly amount: number;
  }[];
};

/**
 * The sentence a contractor who objects writes beside the signature on the payment's report. The
 * words are of the works' general conditions in force for tenders announced before 1.9.2025
 * (article 39/4-e; `YASAL.md`): the petition comes first, its day is in the sentence.
 */
const reservationText = (
  role: PaymentRow["contract_role"],
  petition_on: string
): string =>
  `${role === "main" ? "İdareye" : "İşverene"} verilen ${petition_on.split("-").toReversed().join(".")} tarihli dilekçemde yazılı ihtirazı kayıtla.`;

export type {
  DeductionAmount,
  EscalationRow,
  ExtraKind,
  MissingIndex,
  PaymentCheck,
  PaymentFigures,
  PaymentLine,
  PaymentRow,
  PaymentSheet,
  PaymentTotals,
  WorkMonth,
};
export {
  advanceOf,
  baseAmount,
  escalationOf,
  EXTRA_KINDS,
  overMonths,
  pnOf,
  reservationText,
  totalsOf,
};
