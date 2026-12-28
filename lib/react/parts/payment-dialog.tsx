import { formatDay, todayIso } from "@handijitcom/app-kit";
import {
  readAll,
  useEngine,
  useFormSave,
  useLoad,
} from "@handijitcom/app-kit/program-react";
import { WriteFormDialog } from "@handijitcom/app-kit/react";
import {
  dayAfter,
  monthsBetween,
  PAYMENT_KINDS,
} from "@handijitcom/engine-project-and-records";
import type {
  PaymentKind,
  PaymentRow,
} from "@handijitcom/engine-project-and-records";
import {
  Alert,
  Checkbox,
  Combobox,
  DateField,
  Field,
  Select,
} from "@handijitcom/ui";
import type { ReactElement } from "react";
import { useState } from "react";

import {} from "../kit";

type Choice = {
  readonly id: string;
  readonly code: string;
  readonly name: string;
};
/** What a contract's next payment starts from (`payment.next`). */
type Next = {
  readonly no: number;
  readonly period_start: string;
  /** Its final payment is made: there is no next one. */
  readonly isClosed: boolean;
  /** The payment that is not approved yet. */
  readonly open: string | null;
};

const FIELDS = ["contract", "kind", "period_end", "is_last_interim"];

/** The last day of a day's month. */
const monthEnd = (day: string): string => {
  const next = dayAfter(`${day.slice(0, 7)}-28`, 4);
  return dayAfter(`${next.slice(0, 7)}-01`, -1);
};
/** The last day a period may end on: a month from today. */
const latestEnd = (): string => dayAfter(todayIso(), 31);
/**
 * The day a payment is closed at unless another is written: the last month over, else the end of
 * the month the period is in, as far as it may go.
 */
const suggestedEnd = (start: string): string => {
  const today = todayIso();
  const lastMonth = dayAfter(`${today.slice(0, 7)}-01`, -1);
  if (lastMonth >= start) return lastMonth;
  const end = monthEnd(start > today ? start : today);
  const latest = latestEnd();
  return end > latest ? latest : end;
};

/** Yeni hakediş: which contract, until which day. The amounts come out of the measurements. */
const PaymentDialog = ({
  contract: given,
  row,
  onClose,
  onSaved,
}: {
  /** The contract the screen is of. */
  readonly contract?: string;
  /** The payment to change; none: a new one. */
  readonly row?: PaymentRow;
  readonly onClose: () => void;
  readonly onSaved: (id: string) => void;
}): ReactElement => {
  const { call } = useEngine();
  const save = useFormSave(FIELDS);
  const isFixed = given !== undefined || row !== undefined;
  const [chosen, setChosen] = useState<string | null>(
    row?.contract ?? given ?? null
  );
  const [kind, setKind] = useState<PaymentKind>(row?.kind ?? "interim");
  const [isLast, setLast] = useState(row?.is_last_interim ?? false);
  const [typedEnd, setTypedEnd] = useState<string | null>(
    row?.period_end ?? null
  );
  const contracts = useLoad(
    () =>
      isFixed
        ? Promise.resolve([])
        : readAll<Choice>(call, "contract.contract:list", {
            filters: { status: ["active", "provisional_accepted"] },
            sort: { field: "code", direction: "asc" },
          }),
    []
  );
  // The oldest open job stands chosen: most offices have one.
  const contract = chosen ?? contracts.data?.[0]?.id ?? null;
  const load = useLoad(
    () =>
      contract === null
        ? Promise.resolve(null)
        : call<Next>("payment.next", { contract }),
    [contract]
  );
  // The last contract's answer stays with the load meanwhile: it is not the chosen one's.
  const next = load.isLoading ? null : load.data;
  const open = row === undefined ? (next?.open ?? null) : null;
  const periodEnd =
    typedEnd ?? (next === null ? "" : suggestedEnd(next.period_start));
  const isClosed = row === undefined && next?.isClosed === true;
  const isStopped = open !== null || isClosed;
  const submit = async (): Promise<void> => {
    if (open !== null) {
      onSaved(open);
      return;
    }
    let id: string | undefined;
    const isDone = await save.run(async () => {
      ({ id } = await call<{ id: string }>("payment.payment:save", {
        ...(row === undefined ? {} : { id: row.id, version: row.version }),
        contract,
        kind,
        period_end: periodEnd,
        is_last_interim: kind === "interim" && isLast,
      }));
    }, [
      ...(contract === null
        ? [{ field: "contract", message: "Sözleşmeyi seçin." }]
        : []),
      ...(periodEnd === ""
        ? [{ field: "period_end", message: "Dönem sonunu yazın." }]
        : []),
    ]);
    if (isDone && id !== undefined) onSaved(id);
  };
  return (
    <WriteFormDialog
      isOpen
      onClose={onClose}
      title={row === undefined ? "Yeni hakediş" : `${String(row.no)}. hakediş`}
      description="Tutarlar onaylı ataşmanlardan ve sözleşmeden hesaplanır."
      submitLabel={
        open !== null
          ? "Bitmemiş hakedişi aç"
          : row === undefined
            ? "Devam et"
            : "Kaydet"
      }
      isSubmitting={save.isSaving}
      error={save.error}
      reads={[contracts, load]}
      onSubmit={submit}
      testId="payment-dialog"
    >
      {!isFixed && (
        <Field label="Sözleşme" isRequired error={save.fieldError("contract")}>
          {(control) => (
            <Combobox
              {...control}
              label="Sözleşme"
              labels={{ placeholder: "Sözleşme seçin" }}
              value={contract}
              onChange={(value) => {
                setChosen(value);
                setTypedEnd(null);
              }}
              isLoading={contracts.isLoading}
              options={(contracts.data ?? []).map(({ code, id, name }) => ({
                value: id,
                label: name,
                description: code,
              }))}
            />
          )}
        </Field>
      )}
      {open !== null && (
        <Alert tone="info" title="Bu sözleşmenin bitmemiş bir hakedişi var">
          Yenisini açmadan önce onu onaylayın ya da silin.
        </Alert>
      )}
      {isClosed && (
        <Alert tone="info" title="Bu sözleşmenin kesin hakedişi yapıldı">
          Yeni hakediş açılmaz.
        </Alert>
      )}
      {!isStopped && (
        <>
          <Field label="Tür" isRequired error={save.fieldError("kind")}>
            {(control) => (
              <Select
                {...control}
                label="Tür"
                value={kind}
                onChange={(value) => setKind(value as PaymentKind)}
                options={[...PAYMENT_KINDS]}
              />
            )}
          </Field>
          <Field
            label="Dönem sonu"
            isRequired
            error={save.fieldError("period_end")}
            {...(next === null
              ? {}
              : {
                  hint: `${String(next.no)}. hakediş; dönem ${formatDay(next.period_start)} günü başlıyor, en çok ${formatDay(latestEnd())} gününe kadar olur.`,
                })}
          >
            {(control) => (
              <DateField
                {...control}
                value={periodEnd}
                onChange={(event) => setTypedEnd(event.target.value)}
              />
            )}
          </Field>
          {kind === "interim" && (
            <Checkbox
              label="Son ara hakediş"
              hint="Kalan avansın tamamı bu hakedişte mahsup edilir."
              checked={isLast}
              onChange={(event) => setLast(event.target.checked)}
            />
          )}
        </>
      )}
    </WriteFormDialog>
  );
};

/** The months a payment's period sees. */
const monthsOf = (
  row: Pick<PaymentRow, "period_end" | "period_start">
): readonly string[] => monthsBetween(row.period_start, row.period_end);

export { monthsOf, PaymentDialog };
