import { formatDay } from "@handijitcom/app-kit";
import {
  ReasonDialog,
  sayError,
  useEngine,
  useLoad,
} from "@handijitcom/app-kit/program-react";
import {
  LeaveQuestion,
  RecordPage,
  TableCard,
  useNavigation,
  WriteButton,
} from "@handijitcom/app-kit/react";
import { AttachmentPanel } from "@handijitcom/domain-attachment/react";
import {
  MEASUREMENT_STATE_TONES,
  MEASUREMENT_STATES,
  MEASUREMENT_TARGET,
} from "@handijitcom/engine-project-and-records";
import {
  Alert,
  ConfirmDialog,
  Panel,
  toast,
  UISize,
  UIVariant,
} from "@handijitcom/ui";
import type { ReactElement } from "react";
import { useState } from "react";

import { act, labelIn, qtyText, useAttachmentApi, useLanding } from "../kit";
import { Facts } from "../parts/facts";
import { measuredText, MeasurementDialog } from "../parts/measurement-dialog";
import type {
  Measurement,
  MeasurementContext,
} from "../parts/measurement-dialog";
import {
  errorsOf,
  linesOf,
  newRow,
  rowsOf,
  TakeOffSheet,
  totalOf,
} from "../parts/take-off";
import type { TakeOffLine, TakeOffRow } from "../parts/take-off";
import type { MeasurementTab, Route } from "../routes";

/** What of the line is made, with this measurement when it is not counted yet. */
const LineFacts = ({
  row,
  qty,
  line,
}: {
  readonly row: Measurement;
  /** The measurement's quantity as it stands on the screen. */
  readonly qty: number;
  readonly line: MeasurementContext["lines"][number] | undefined;
}): ReactElement => {
  const isCounted = row.status === "approved";
  const cum = line?.cum ?? 0;
  const next = row.is_shared || isCounted ? cum : cum + qty;
  const planned = line?.contract_qty ?? 0;
  return (
    <>
      <Panel title="Yapılan iş">
        <Facts
          items={[
            ["Sözleşme", row.contract_name],
            ["İş grubu", row.group_name],
            [
              "İşi yapan",
              row.subcontract_name === null
                ? "Kendi ekibimiz"
                : `${row.subcontract_name} (${String(row.subcontract_work)})`,
            ],
            [
              row.is_shared ? "Bugüne kadar gerçekleşen" : "Bu ataşman",
              measuredText(qty, row),
            ],
            ["Sözleşmede", row.is_shared ? null : measuredText(planned, row)],
            [
              isCounted ? "Onaylı toplam" : "Bundan önce onaylanan",
              measuredText(cum, row),
            ],
          ]}
        />
      </Panel>
      {!row.is_shared && planned > 0 && next > planned && (
        <Alert tone="warning" title="Sözleşmedeki miktar aşılıyor">
          {`Bu ataşmanla toplam ${measuredText(next, row)} oluyor, sözleşmede ${measuredText(planned, row)} var. Fazlası iş artışıdır; onayını almadan hakedişe koymayın.`}
        </Alert>
      )}
    </>
  );
};

/** A measurement: its measures, its sketches and photos, and its way to the approval. */
const MeasurementPage = ({
  id,
  tab = "measures",
}: {
  readonly id: string;
  readonly tab?: MeasurementTab;
}): ReactElement => {
  const { call, print } = useEngine();
  const files = useAttachmentApi();
  const navigation = useNavigation<Route>();
  const land = useLanding();
  const [round, setRound] = useState(0);
  const [typed, setTyped] = useState<readonly TakeOffRow[] | null>(null);
  const [isBusy, setBusy] = useState(false);
  const [dialog, setDialog] = useState<"edit" | "remove" | "return" | null>(
    null
  );
  const owner = { type: MEASUREMENT_TARGET, id };
  const load = useLoad(async () => {
    const [row, lines] = await Promise.all([
      call<Measurement>("measurement.measurement:get", id),
      call<readonly TakeOffLine[]>("quantity.get", owner),
    ]);
    const context = await call<MeasurementContext>("measurement.context", {
      contract: row.contract,
    });
    return {
      row,
      kept: rowsOf(lines),
      line: context.lines.find((line) => line.id === row.line),
    };
  }, [id, round]);
  const reload = (): void => setRound((value) => value + 1);
  const { kept = [], line, row } = load.data ?? {};
  const isOpen = row !== undefined && row.status !== "approved";
  const isSheet = row?.is_shared === false;
  const rows = typed ?? (kept.length === 0 && isOpen ? [newRow([])] : kept);
  const isWrong = Object.keys(errorsOf(rows)).length > 0;
  const isDirty = typed !== null;
  const qty =
    typed !== null && linesOf(rows).length > 0
      ? totalOf(rows)
      : (row?.qty ?? 0);

  /** Writes the measures, does what comes next and reads the page again. */
  const run = async (
    next: () => Promise<unknown>,
    said: string
  ): Promise<void> => {
    setBusy(true);
    try {
      if (isDirty) {
        await call("quantity.save", { owner, lines: linesOf(rows) });
        setTyped(null);
      }
      await next();
      toast.success(said);
    } catch (cause) {
      toast.error(sayError(cause));
    } finally {
      setBusy(false);
      reload();
    }
  };
  const save = (): Promise<void> =>
    run(() => Promise.resolve(), "Ölçüler kaydedildi.");
  const submit = (): Promise<void> =>
    run(
      () => call("measurement.submit", { id }),
      "Ataşman kontrole gönderildi."
    );
  const approve = (): Promise<void> =>
    run(
      () => call("measurement.review", { isApproved: true, ids: [id] }),
      "Ataşman onaylandı; yeşil deftere girdi."
    );
  const remove = (): Promise<void> =>
    act(async () => {
      const gone = await call<{ id: string; version: number }>(
        "measurement.measurement:remove",
        { id, version: (row as Measurement).version }
      );
      toast.success("Ataşman silindi.", {
        action: {
          label: "Geri al",
          onClick: () =>
            void act(async () => {
              await call("measurement.measurement:restore", {
                id: gone.id,
                version: gone.version,
              });
              navigation.navigate({ view: "measurement", id });
            }),
        },
      });
      setTyped(null);
      land({ view: "measurements" });
    });
  const isBlocked = isBusy || isWrong;
  const step = {
    isLoading: isBusy,
    isDisabled: isWrong,
    ...(isWrong ? { disabledReason: "Önce işaretli ölçüleri düzeltin." } : {}),
    isWrite: true,
  };
  return (
    <>
      <LeaveQuestion isDirty={isDirty && !isBusy} />
      <RecordPage
        title={
          row === undefined
            ? "Ataşman"
            : `${row.line_code} ${row.line_description}`
        }
        {...(row === undefined
          ? {}
          : {
              reference: row.code,
              status: {
                label: labelIn(MEASUREMENT_STATES, row.status),
                tone: MEASUREMENT_STATE_TONES[row.status],
              },
              meta: [
                row.code,
                formatDay(row.measured_on),
                measuredText(qty, row),
              ].join(" · "),
            })}
        back={{
          label: "Ataşmanlar",
          onClick: () => navigation.navigate({ view: "measurements" }),
        }}
        {...(row?.status === "in_review"
          ? {
              nextStep: {
                ...step,
                label: "Onayla",
                onClick: () => void approve(),
              },
              secondaryActions: [
                {
                  id: "return",
                  label: "İade et",
                  isWrite: true,
                  onSelect: () => setDialog("return"),
                },
              ],
            }
          : isOpen
            ? {
                nextStep: {
                  ...step,
                  label:
                    row.status === "returned"
                      ? "Yeniden kontrole gönder"
                      : "Kontrole gönder",
                  onClick: () => void submit(),
                },
              }
            : {})}
        actions={
          row === undefined
            ? []
            : [
                {
                  id: "print",
                  label: "Föyü yazdır",
                  onSelect: () =>
                    void print({ output: "measurement-sheet", record: id }),
                },
                ...(isOpen
                  ? [
                      {
                        id: "edit",
                        label: "Bilgileri düzenle",
                        isWrite: true,
                        onSelect: () => setDialog("edit"),
                      },
                      ...(row.status === "in_review"
                        ? []
                        : [
                            {
                              id: "approve",
                              label: "Kontrole göndermeden onayla",
                              isWrite: true,
                              ...(isWrong
                                ? {
                                    isDisabled: true,
                                    disabledReason:
                                      "Önce işaretli ölçüleri düzeltin.",
                                  }
                                : {}),
                              onSelect: () => void approve(),
                            },
                          ]),
                      {
                        id: "remove",
                        label: "Sil",
                        isWrite: true,
                        isDanger: true,
                        onSelect: () => setDialog("remove"),
                      },
                    ]
                  : row.is_in_payment
                    ? []
                    : [
                        {
                          id: "return",
                          label: "İade et",
                          isWrite: true,
                          onSelect: () => setDialog("return"),
                        },
                      ]),
              ]
        }
        isLoading={load.isLoading && load.data === null}
        error={load.error}
        onRetry={load.reload}
        activeTabId={tab}
        onTabChange={(next) =>
          navigation.replace({
            view: "measurement",
            id,
            tab: next as MeasurementTab,
          })
        }
        testId="measurement"
        tabs={[
          {
            id: "measures",
            label: "Ölçüler",
            frame: "cards",
            content: row !== undefined && (
              <>
                {row.return_note !== null && (
                  <Alert tone="danger" title="İade nedeni">
                    {row.return_note}
                  </Alert>
                )}
                <LineFacts row={row} qty={qty} line={line} />
                {isSheet && (
                  <TableCard
                    title="Ölçüler"
                    footer={
                      !isOpen
                        ? "Onaylı ataşman değiştirilemez."
                        : row.measure_count === 0 && row.qty !== 0
                          ? `Miktar elle yazıldı (${measuredText(row.qty, row)}); ölçü yazarsanız onların toplamı geçer.`
                          : `Toplam ${qtyText(totalOf(rows))} ${row.unit}`
                    }
                    {...(isOpen
                      ? {
                          toolbar: (
                            <WriteButton
                              type="button"
                              variant={UIVariant.SECONDARY}
                              size={UISize.SMALL}
                              disabled={!isDirty || isBlocked}
                              onClick={() => void save()}
                            >
                              Ölçüleri kaydet
                            </WriteButton>
                          ),
                        }
                      : {})}
                  >
                    <TakeOffSheet
                      rows={rows}
                      onChange={(change) =>
                        setTyped((all) => change(all ?? rows))
                      }
                      unit={row.unit}
                      isReadOnly={!isOpen}
                    />
                  </TableCard>
                )}
              </>
            ),
          },
          ...(files === null
            ? []
            : [
                {
                  id: "files",
                  label: "Kroki ve fotoğraflar",
                  content: (
                    <AttachmentPanel
                      api={files}
                      entity={owner}
                      title="Kroki ve fotoğraflar"
                      hasOpenButton
                      isAddPrimary={false}
                    />
                  ),
                },
              ]),
        ]}
      />
      {dialog === "edit" && row !== undefined && (
        <MeasurementDialog
          row={row}
          onClose={() => setDialog(null)}
          onSaved={() => {
            setDialog(null);
            reload();
          }}
        />
      )}
      {dialog === "return" && (
        <ReasonDialog
          title="Ataşmanı iade et"
          description="Yazdığınız neden ataşmanın üstünde görünür."
          submitLabel="İade et"
          onClose={() => setDialog(null)}
          onSubmit={async (note) => {
            await call("measurement.review", {
              isApproved: false,
              ids: [id],
              note,
            });
            setDialog(null);
            setTyped(null);
            toast.success("Ataşman iade edildi.");
            reload();
          }}
        />
      )}
      {dialog === "remove" && row !== undefined && (
        <ConfirmDialog
          isOpen
          variant="destructive"
          title={`${row.code} silinsin mi?`}
          description="Ölçüleri de silinir. Sildikten hemen sonra çıkan iletiden geri alabilirsiniz."
          confirmLabel="Sil"
          onClose={() => setDialog(null)}
          onConfirm={remove}
        />
      )}
    </>
  );
};

export { MeasurementPage };
