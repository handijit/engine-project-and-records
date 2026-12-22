import type {
  ExtraKind,
  PaymentSheet,
} from "@handijitcom/engine-project-and-records";

/** What the user says of a payment beside its period, as `payment.calculate` takes it. */
type Given = {
  readonly months: readonly {
    readonly month: string;
    readonly index_month: string;
    readonly work: number | null;
    readonly is_deferred: boolean;
  }[];
  readonly entered: readonly {
    readonly deduction: string;
    readonly amount: number;
  }[];
  readonly extras: readonly Extra[];
};
/** A deduction of one payment alone; a refund's amount is what goes back. */
type Extra = {
  readonly kind: ExtraKind;
  readonly label: string;
  readonly amount: number;
  readonly note: string;
  readonly refund_of: string;
};

/** The same out of a payment already worked out. */
const givenIn = ({
  deductions,
  escalation,
}: Pick<PaymentSheet, "deductions" | "escalation">): Given => ({
  months: escalation
    .filter(({ settles_id }) => settles_id === null)
    .map(({ index_month, status, work_amount, work_month }) => ({
      month: work_month,
      index_month,
      work: work_amount,
      is_deferred: status === "deferred",
    })),
  entered: deductions.flatMap(({ deduction_def_id, entered_amount }) =>
    deduction_def_id === null || entered_amount === null
      ? []
      : [{ deduction: deduction_def_id, amount: entered_amount }]
  ),
  extras: deductions.flatMap((row) =>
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
  ),
});

export type { Extra, Given };
export { givenIn };
