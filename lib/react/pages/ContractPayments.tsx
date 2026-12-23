import { formatDay } from "@handijitcom/app-kit";
import {
  ListCount,
  readAll,
  useEngine,
  useLoad,
} from "@handijitcom/app-kit/program-react";
import {
  PatternState,
  TableCard,
  useNavigation,
  WriteButton,
} from "@handijitcom/app-kit/react";
import type { PaymentRow } from "@handijitcom/engine-project-and-records";
import {
  ConfirmDialog,
  DataTable,
  EmptyState,
  Panel,
  toast,
  UISize,
  UIVariant,
} from "@handijitcom/ui";
import type { ReactElement } from "react";
import { useState } from "react";

import { act, moneyText } from "../kit";
import { Facts } from "../parts/facts";
import { PaymentDialog } from "../parts/payment-dialog";
import type { Route } from "../routes";
import type { Contract } from "./ContractsPage";
import { PAYMENT_COLUMNS } from "./PaymentsPage";

/** What was paid before the program, as `contract.opening` answers it. */
type Opening = {
  readonly no: number;
  readonly periodEnd: string;
  readonly a: number;
  readonly b: number;
  readonly advance: number;
};

/** What was paid before the program; it goes only while no payment stands on it. */
const OpeningPanel = ({
  contract,
  opening,
  isFixed,
  onRemoved,
}: {
  readonly contract: string;
  readonly opening: Opening;
  readonly isFixed: boolean;
  readonly onRemoved: () => void;
}): ReactElement => {
  const { call } = useEngine();
  const [isAsking, setAsking] = useState(false);
  return (
    <Panel
      title="Programdan önceki hakedişler"
      {...(isFixed
        ? {}
        : {
            actions: (
              <WriteButton
                type="button"
                variant={UIVariant.SECONDARY}
                size={UISize.SMALL}
                onClick={() => setAsking(true)}
              >
                Sil ve yeniden gir
              </WriteButton>
            ),
          })}
    >
      <Facts
        items={[
          ["Son hakediş", `${String(opening.no)} no.lu`],
          ["Dönem sonu", formatDay(opening.periodEnd)],
          ["Yapılan iş (A)", moneyText(opening.a)],
          ["Fiyat farkı (B)", moneyText(opening.b)],
          ["Mahsup edilen avans", moneyText(opening.advance)],
        ]}
      />
      {isAsking && (
        <ConfirmDialog
          isOpen
          variant="destructive"
          title="Önceki hakedişler silinsin mi?"
          description="Girdiğiniz kümülatifler silinir; yeniden girebilirsiniz."
          confirmLabel="Sil"
          onClose={() => setAsking(false)}
          onConfirm={() =>
            act(async () => {
              await call("contract.removeOpening", { contract });
              toast.success("Önceki hakedişler silindi.");
              onRemoved();
            })
          }
        />
      )}
    </Panel>
  );
};

/** Hakedişler: a contract's payments, after what was paid before the program. */
const PaymentsTab = ({
  contract,
  opening,
  isReadOnly,
  onChanged,
}: {
  readonly contract: Contract;
  readonly opening: Opening | null;
  readonly isReadOnly: boolean;
  readonly onChanged: () => void;
}): ReactElement => {
  const { call } = useEngine();
  const navigation = useNavigation<Route>();
  const [isAdding, setAdding] = useState(false);
  const load = useLoad(
    () =>
      readAll<PaymentRow>(call, "payment.payment:list", {
        filters: { contract: [contract.id] },
      }),
    [contract.id, contract.version, opening === null]
  );
  const rows = (load.data ?? []).filter(({ is_opening }) => !is_opening);
  const isWritable = !isReadOnly && contract.line_count > 0;
  // One payment at a time: the open one is finished first.
  const isWaiting = rows.some(({ status }) => status !== "approved");
  const add = (variant: UIVariant): ReactElement => (
    <WriteButton
      type="button"
      variant={variant}
      size={UISize.SMALL}
      onClick={() => setAdding(true)}
    >
      Yeni hakediş
    </WriteButton>
  );
  return (
    <PatternState
      isLoading={load.isLoading && load.data === null}
      error={load.error}
      onRetry={load.reload}
    >
      {rows.length === 0 && opening === null ? (
        <EmptyState
          title="Bu sözleşmede henüz hakediş yok."
          description={
            contract.line_count === 0
              ? "Önce Kalemler sekmesinde sözleşmenin kalemlerini yazın."
              : "İşin önceki hakedişleri program dışında yapıldıysa önce son hakedişin tutarlarını ve kümülatiflerini girin; sonraki hakediş oradan devam eder."
          }
          {...(isWritable
            ? {
                action: (
                  <span className="construction-row-actions">
                    {add(UIVariant.PRIMARY)}
                    <WriteButton
                      type="button"
                      variant={UIVariant.SECONDARY}
                      size={UISize.SMALL}
                      onClick={() =>
                        navigation.navigate({
                          view: "contract-opening",
                          id: contract.id,
                        })
                      }
                    >
                      Önceki hakedişleri gir
                    </WriteButton>
                  </span>
                ),
              }
            : {})}
        />
      ) : (
        <>
          <TableCard
            title="Hakedişler"
            footer={
              <ListCount
                list={{ data: { rows, total: rows.length } }}
                noun="hakediş"
              />
            }
            {...(isWritable && !isWaiting
              ? { toolbar: add(UIVariant.PRIMARY) }
              : {})}
          >
            <DataTable<PaymentRow>
              label="Hakedişler"
              rows={[...rows]}
              getRowKey={(row) => row.id}
              onRowActivate={({ id }) =>
                navigation.navigate({ view: "payment", id })
              }
              emptyMessage="Programda henüz hakediş yok; önceki hakedişler aşağıda."
              columns={[...PAYMENT_COLUMNS]}
            />
          </TableCard>
          {opening !== null && (
            <OpeningPanel
              contract={contract.id}
              opening={opening}
              isFixed={isReadOnly || rows.length > 0}
              onRemoved={onChanged}
            />
          )}
        </>
      )}
      {isAdding && (
        <PaymentDialog
          contract={contract.id}
          onClose={() => setAdding(false)}
          onSaved={(id) => navigation.navigate({ view: "payment", id })}
        />
      )}
    </PatternState>
  );
};

export type { Opening };
export { PaymentsTab };
