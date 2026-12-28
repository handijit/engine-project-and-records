import { formatDay, todayIso } from "@handijitcom/app-kit";
import {
  ProgramRecordDialog,
  readAll,
  useEngine,
  useLoad,
} from "@handijitcom/app-kit/program-react";
import {
  PatternState,
  TableCard,
  WriteButton,
} from "@handijitcom/app-kit/react";
import type { PaymentRow } from "@handijitcom/engine-project-and-records";
import { DataTable, toast, UISize, UIVariant } from "@handijitcom/ui";
import type { ReactElement } from "react";
import { useState } from "react";

import { act, moneyText } from "../kit";
import { useRecordColumns } from "../parts/cells";
import type { Contract } from "./ContractsPage";

/** The money of a payment (`payment.receipt`). */
type Receipt = Readonly<Record<string, unknown>> & {
  readonly id: string;
  readonly version: number;
  readonly amount: number;
  readonly received_on: string | null;
  readonly note: string | null;
};

/** What came and what is left, under the name of a payment or of a contract. */
const moneyFacts = ({
  is_owed,
  left,
  received,
}: Pick<Contract, "is_owed" | "left" | "received">): readonly string[] =>
  left === null
    ? []
    : [
        `${is_owed ? "ödenen" : "alınan"} ${moneyText(received)}`,
        left < 0 ? `${moneyText(-left)} fazla` : `kalan ${moneyText(left)}`,
      ];

/**
 * Gelen para, a subcontractor's Ödenen para: what of an approved payment came until now. It is
 * kept with the payment alone, so neither a till nor an account changes.
 */
const PaymentMoney = ({
  payment,
  onChanged,
}: {
  readonly payment: PaymentRow;
  readonly onChanged: () => void;
}): ReactElement => {
  const { call } = useEngine();
  const [isAdding, setAdding] = useState(false);
  const { id, is_opening, is_owed, left, payable, received, status } = payment;
  const load = useLoad(
    () =>
      readAll<Receipt>(call, "payment.receipt:list", {
        filters: { payment: [id] },
      }),
    [id, received]
  );
  const title = is_owed ? "Ödenen para" : "Gelen para";
  const action = is_owed ? "Ödedim" : "Para geldi";
  const changed = (): void => {
    load.reload();
    onChanged();
  };
  const remove = (row: Receipt): Promise<void> =>
    act(async () => {
      const gone = await call<{ id: string; version: number }>(
        "payment.receipt:remove",
        { id: row.id, version: row.version }
      );
      toast.success("Para satırı silindi.", {
        action: {
          label: "Geri al",
          onClick: () =>
            void act(async () => {
              await call("payment.receipt:restore", {
                id: gone.id,
                version: gone.version,
              });
              changed();
            }),
        },
      });
      changed();
    });
  const columns = useRecordColumns<Receipt>({
    record: "receipt",
    // The row is all there is of it: no name opens a page.
    name: "",
    canWrite: status === "approved",
    onOpen: () => undefined,
    onChanged: changed,
    columns: [
      {
        key: "received_on",
        label: "Tarih",
        render: (row) =>
          row.received_on === null ? "" : formatDay(row.received_on),
      },
      {
        key: "amount",
        label: "Tutar",
        isMoney: true,
        isAlwaysVisible: true,
        render: (row) => moneyText(row.amount),
      },
      { key: "note", label: "Açıklama", render: (row) => row.note ?? "" },
      {
        key: "actions",
        srLabel: "İşlemler",
        readOnly: "page",
        render: (row) => (
          <WriteButton
            type="button"
            variant={UIVariant.SECONDARY}
            size={UISize.XSMALL}
            aria-label={`${moneyText(row.amount)}: sil`}
            onClick={() => remove(row)}
          >
            Sil
          </WriteButton>
        ),
      },
    ],
  });
  return (
    <PatternState
      isLoading={load.isLoading && load.data === null}
      error={load.error}
      onRetry={load.reload}
    >
      <TableCard
        title={title}
        footer={
          left === null
            ? `Ödenecek ${moneyText(payable)}`
            : [`Ödenecek ${moneyText(payable)}`, ...moneyFacts(payment)].join(
                " · "
              )
        }
        {...(status === "approved" && !is_opening
          ? {
              toolbar: (
                <WriteButton
                  type="button"
                  variant={UIVariant.SECONDARY}
                  size={UISize.SMALL}
                  onClick={() => setAdding(true)}
                >
                  {action}
                </WriteButton>
              ),
            }
          : {})}
      >
        <DataTable<Receipt>
          label={title}
          rows={[...(load.data ?? [])]}
          getRowKey={(row) => row.id}
          emptyMessage={
            is_owed
              ? "Bu hakedişe henüz ödeme yazılmadı."
              : "Bu hakedişten gelen para henüz yazılmadı."
          }
          columns={columns}
        />
      </TableCard>
      {isAdding && (
        <ProgramRecordDialog
          record="receipt"
          title={action}
          fields={["amount", "received_on", "note"]}
          initial={{
            payment: id,
            received_on: todayIso(),
            // All of what is left, unless less came.
            ...((left ?? payable) > 0 ? { amount: left ?? payable } : {}),
          }}
          onClose={() => setAdding(false)}
          onSaved={() => {
            setAdding(false);
            toast.success(is_owed ? "Ödeme yazıldı." : "Gelen para yazıldı.");
            changed();
          }}
        />
      )}
    </PatternState>
  );
};

export { moneyFacts, PaymentMoney };
