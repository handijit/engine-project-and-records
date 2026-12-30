import { formatDay, todayIso } from "@handijitcom/app-kit";
import {
  ListCount,
  readAll,
  useEngine,
  useLoad,
  useMoreList,
} from "@handijitcom/app-kit/program-react";
import {
  PatternState,
  TableCard,
  useNavigation,
  WriteButton,
} from "@handijitcom/app-kit/react";
import { isShared } from "@handijitcom/engine-project-and-records";
import type {
  LedgerEntry,
  LedgerLine,
} from "@handijitcom/engine-project-and-records";
import {
  ConfirmDialog,
  DataTable,
  DateField,
  Modal,
  toast,
  UISize,
  UIVariant,
} from "@handijitcom/ui";
import type { ReactElement } from "react";
import { useState } from "react";

import { act, qtyText } from "../kit";
import { measuredText, MeasurementDialog } from "../parts/measurement-dialog";
import type { Measurement } from "../parts/measurement-dialog";
import { useRecordColumns } from "../parts/cells";
import type { Route } from "../routes";
import type { Contract } from "./ContractsPage";
import { canEditMeasurement, MEASUREMENT_COLUMNS } from "./MeasurementsPage";

/** Ataşmanlar: a contract's measurements, and the approval of all that wait for it. */
const MeasurementsTab = ({
  contract,
  isReadOnly,
}: {
  readonly contract: Contract;
  readonly isReadOnly: boolean;
}): ReactElement => {
  const { call } = useEngine();
  const navigation = useNavigation<Route>();
  const [dialog, setDialog] = useState<"add" | "approve" | null>(null);
  const [round, setRound] = useState(0);
  const load = useMoreList<Measurement>(
    "measurement.measurement:list",
    { filters: { contract: [contract.id] } },
    [round]
  );
  // "Approve what waits" is said of all of them, on screen or not.
  const unapproved = useLoad(
    () =>
      readAll<Measurement>(call, "measurement.measurement:list", {
        filters: { contract: [contract.id], status: ["entered", "in_review"] },
      }),
    [contract.id, round]
  );
  // One with nothing written in it yet has nothing to approve.
  const waiting = (unapproved.data ?? []).filter(({ qty }) => qty !== 0);
  const open = ({ id }: Measurement): void =>
    navigation.navigate({ view: "measurement", id });
  const columns = useRecordColumns<Measurement>({
    record: "measurement",
    columns: MEASUREMENT_COLUMNS,
    canEdit: canEditMeasurement,
    canWrite: !isReadOnly,
    onOpen: open,
    onChanged: load.reload,
  });
  return (
    <TableCard
      title="Ataşmanlar"
      footer={<ListCount list={load} />}
      {...(isReadOnly || contract.line_count === 0
        ? {}
        : {
            toolbar: (
              <span className="construction-row-actions">
                {waiting.length > 0 && (
                  <WriteButton
                    type="button"
                    variant={UIVariant.SECONDARY}
                    size={UISize.SMALL}
                    onClick={() => setDialog("approve")}
                  >
                    {`Bekleyenleri onayla (${String(waiting.length)})`}
                  </WriteButton>
                )}
                <WriteButton
                  type="button"
                  variant={UIVariant.PRIMARY}
                  size={UISize.SMALL}
                  onClick={() => setDialog("add")}
                >
                  Ataşman gir
                </WriteButton>
              </span>
            ),
          })}
    >
      <PatternState
        isLoading={load.isLoading && load.data === null}
        error={load.error}
        onRetry={load.reload}
      >
        <DataTable<Measurement>
          label="Ataşmanlar"
          rows={[...(load.data?.rows ?? [])]}
          getRowKey={(row) => row.id}
          onRowActivate={open}
          emptyMessage={
            contract.line_count === 0
              ? "Önce Kalemler sekmesinde sözleşmenin kalemlerini yazın."
              : "Bu sözleşmede henüz ataşman yok."
          }
          columns={columns}
        />
      </PatternState>
      {dialog === "add" && (
        <MeasurementDialog
          contract={contract.id}
          onClose={() => setDialog(null)}
          onSaved={({ id }) => {
            setDialog(null);
            navigation.navigate({ view: "measurement", id });
          }}
        />
      )}
      {dialog === "approve" && (
        <ConfirmDialog
          isOpen
          title={`${String(waiting.length)} ataşman onaylansın mı?`}
          description="Onaylananlar yeşil deftere girer. Hakedişe girene kadar tek tek iade edebilirsiniz."
          confirmLabel="Onayla"
          onClose={() => setDialog(null)}
          onConfirm={() =>
            act(async () => {
              await call("measurement.review", {
                isApproved: true,
                ids: waiting.map(({ id }) => id),
              });
              setDialog(null);
              toast.success("Bekleyen ataşmanlar onaylandı.");
              setRound((value) => value + 1);
            })
          }
        />
      )}
    </TableCard>
  );
};

/** The measurements a line of the ledger comes from. */
const EntriesDialog = ({
  line,
  isPercent,
  textOf,
  onClose,
}: {
  readonly line: LedgerLine;
  /** Each measurement says all that is made until its day: beside it, what it added. */
  readonly isPercent: boolean;
  readonly textOf: (qty: number) => string;
  readonly onClose: () => void;
}): ReactElement => {
  const navigation = useNavigation<Route>();
  return (
    <Modal
      isOpen
      onClose={onClose}
      title={`${line.code} ${line.description}`}
      description={`Önceki ${textOf(line.prev)}, bu dönem ${textOf(line.period)}, toplam ${textOf(line.cum)}.`}
      testId="ledger-entries"
    >
      <DataTable<LedgerEntry>
        label="Kalemin ataşmanları"
        rows={[...line.measurements]}
        getRowKey={(row) => row.id}
        onRowActivate={({ id }) => {
          // The ledger stays in its tab: come back to, it does not have the window over it.
          onClose();
          navigation.navigate({ view: "measurement", id });
        }}
        emptyMessage="Bu kalemin onaylı ataşmanı yok."
        columns={[
          {
            key: "code",
            readOnly: "log",
            label: "Ataşman",
            isAlwaysVisible: true,
            render: (row) => row.code,
          },
          {
            key: "day",
            readOnly: "log",
            label: "Ölçü tarihi",
            render: (row) => formatDay(row.measured_on),
          },
          {
            key: "subcontract",
            readOnly: "log",
            label: "İşi yapan",
            render: (row) => row.subcontract ?? "",
          },
          {
            key: "period",
            readOnly: "log",
            label: "Dönem",
            render: (row) => (row.is_paid ? "Önceki" : "Bu dönem"),
          },
          {
            key: "part",
            readOnly: "computed",
            label: isPercent ? "Eklenen" : "Miktar",
            isNumeric: true,
            isAlwaysVisible: true,
            render: (row) => textOf(row.part),
          },
          ...(isPercent
            ? [
                {
                  key: "qty",
                  readOnly: "computed" as const,
                  label: "Bugüne kadar",
                  isNumeric: true,
                  render: (row: LedgerEntry) => textOf(row.qty),
                },
              ]
            : []),
        ]}
      />
    </Modal>
  );
};

/** Yeşil defter: what was made of every line until a day, out of the approved measurements. */
const LedgerTab = ({
  contract,
}: {
  readonly contract: Contract;
}): ReactElement => {
  const { call, excel, print } = useEngine();
  const [until, setUntil] = useState(todayIso());
  const [opened, setOpened] = useState<LedgerLine | null>(null);
  const load = useLoad(
    () =>
      until === ""
        ? Promise.resolve([])
        : call<readonly LedgerLine[]>("ledger.build", {
            contract: contract.id,
            until,
          }),
    [contract.id, until]
  );
  const lines = load.data ?? [];
  const textIn =
    (line: LedgerLine) =>
    (qty: number): string =>
      measuredText(qty, {
        is_shared: isShared(contract, line),
        unit: line.unit,
      });
  const isMade = lines.some(({ cum }) => cum !== 0);
  const paper = {
    output: "green-book",
    record: contract.id,
    params: { until },
  };
  return (
    <TableCard
      title="Yeşil defter"
      footer="Yalnız onaylı ataşmanlar sayılır; hakedişe girmemiş miktarlar düzeltilebilir. Ataşmanlarını görmek için kalemi açın."
      toolbar={
        <span className="construction-row-actions">
          <DateField
            size="sm"
            aria-label="Şu tarihe kadar"
            value={until}
            onChange={(event) => setUntil(event.target.value)}
          />
          <WriteButton
            isWrite={false}
            type="button"
            variant={UIVariant.SECONDARY}
            size={UISize.SMALL}
            disabled={!isMade}
            onClick={() => excel(paper)}
          >
            Excel’e aktar
          </WriteButton>
          <WriteButton
            isWrite={false}
            type="button"
            variant={UIVariant.SECONDARY}
            size={UISize.SMALL}
            disabled={!isMade}
            onClick={() => print(paper)}
          >
            Yazdır
          </WriteButton>
        </span>
      }
    >
      <PatternState
        isLoading={load.isLoading && load.data === null}
        error={load.error}
        onRetry={load.reload}
      >
        <DataTable<LedgerLine>
          label="Yeşil defter"
          rows={[...lines]}
          getRowKey={(row) => row.id}
          onRowActivate={setOpened}
          emptyMessage={
            until === ""
              ? "Tarihi yazın."
              : "Önce Kalemler sekmesinde sözleşmenin kalemlerini yazın."
          }
          columns={[
            {
              key: "code",
              readOnly: "computed",
              label: "Poz no",
              isAlwaysVisible: true,
              render: (row) => row.code,
            },
            {
              key: "description",
              readOnly: "computed",
              label: "Tanım",
              render: (row) => row.description,
            },
            {
              key: "planned",
              readOnly: "computed",
              label: "Sözleşmede",
              isNumeric: true,
              render: (row) =>
                isShared(contract, row) ? "" : textIn(row)(row.contract_qty),
            },
            {
              key: "prev",
              readOnly: "computed",
              label: "Önceki",
              isNumeric: true,
              render: (row) => (row.prev === 0 ? "" : qtyText(row.prev)),
            },
            {
              key: "period",
              readOnly: "computed",
              label: "Bu dönem",
              isNumeric: true,
              render: (row) => (row.period === 0 ? "" : qtyText(row.period)),
            },
            {
              key: "cum",
              readOnly: "computed",
              label: "Toplam",
              isNumeric: true,
              isAlwaysVisible: true,
              render: (row) => (row.cum === 0 ? "" : textIn(row)(row.cum)),
            },
          ]}
        />
      </PatternState>
      {opened !== null && (
        <EntriesDialog
          line={opened}
          isPercent={isShared(contract, opened)}
          textOf={textIn(opened)}
          onClose={() => setOpened(null)}
        />
      )}
    </TableCard>
  );
};

export { LedgerTab, MeasurementsTab };
