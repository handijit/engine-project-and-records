import type {
  EscalationRow,
  ExtraKind,
  PaymentSheet,
} from "@handijitcom/engine-project-and-records";

/** A deduction of one payment alone; a refund's amount is what goes back. */
type Extra = {
  readonly kind: ExtraKind;
  readonly label: string;
  readonly amount: number;
  readonly note: string;
  readonly refund_of: string;
};

/** What changes in a payment, as `payment.calculate` takes it: the rest stays as it is kept. */
type PaymentChange = {
  readonly months?: readonly {
    readonly month: string;
    readonly index_month?: string;
    readonly work?: number;
    readonly is_deferred?: boolean;
  }[];
  readonly entered?: readonly {
    readonly deduction: string;
    readonly amount: number;
  }[];
  /** All of them: one left out is taken away. */
  readonly extras?: readonly Extra[];
};
/** Keeps a change and works the payment out again; a refused one throws. */
type ChangePayment = (change: PaymentChange) => Promise<void>;

/** The period's own months, without those an earlier payment put off. */
const ownMonths = (rows: readonly EscalationRow[]): readonly EscalationRow[] =>
  rows.filter(({ settles_id }) => settles_id === null);

const extrasIn = ({
  deductions,
}: Pick<PaymentSheet, "deductions">): readonly Extra[] =>
  deductions.flatMap((row) =>
    row.deduction_def_id === null
      ? [
          {
            kind: row.kind as ExtraKind,
            label: row.label,
            amount: Math.abs(row.amount),
            note: row.note,
            refund_of: row.refund_of,
          },
        ]
      : []
  );

export type { ChangePayment, Extra };
export { extrasIn, ownMonths };
