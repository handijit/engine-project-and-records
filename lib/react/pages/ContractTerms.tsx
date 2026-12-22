import {
  ProgramRecordDialog,
  sayError,
  useEngine,
  useFormSave,
  useLoad,
} from "@handijitcom/app-kit/program-react";
import {
  PatternState,
  TableCard,
  WriteButton,
  WriteFormDialog,
} from "@handijitcom/app-kit/react";
import {
  DEDUCTION_BASES,
  DEDUCTION_TEMPLATES,
  monthsBetween,
  monthText,
  readMonth,
} from "@handijitcom/engine-project-and-records";
import type {
  Coefficient,
  DeductionTemplate,
  ScheduleMonth,
} from "@handijitcom/engine-project-and-records";
import {
  Button,
  DataTable,
  Field,
  Select,
  StatusBadge,
  toast,
  UISize,
  UIVariant,
} from "@handijitcom/ui";
import type { ReactElement } from "react";
import { useState } from "react";

import {
  act,
  labelIn,
  LIST_LIMIT,
  moneyText,
  rateText,
  ratioText,
} from "../kit";
import type { Page } from "../kit";
import { DraftSheet } from "../parts/draft-sheet";
import { pickColumns } from "../parts/pick-file";
import { fileNumber, parseScaled, parseText, scaledText } from "../parts/sheet";
import { RemoveButton } from "../parts/small-list";
import type { Contract } from "./ContractsPage";

/** What a contract is paid by, as `contract.terms` answers it. */
type Terms = {
  readonly template: DeductionTemplate;
  readonly coefficients: readonly Coefficient[];
  readonly schedule: readonly ScheduleMonth[];
  /** The shares of a lump sum's work groups, together (Ratio6). */
  readonly weight: number;
};
type DeductionRow = Readonly<Record<string, unknown>> & {
  readonly id: string;
  readonly version: number;
  readonly kind: string;
  readonly label: string;
  readonly base: string;
  readonly rate: number | null;
  readonly basis: string | null;
  readonly is_confirmed: boolean;
};

const TemplateDialog = ({
  contract,
  offered,
  onClose,
  onApplied,
}: {
  readonly contract: string;
  readonly offered: DeductionTemplate;
  readonly onClose: () => void;
  readonly onApplied: () => void;
}): ReactElement => {
  const { call } = useEngine();
  const [template, setTemplate] = useState<string>(offered);
  const save = useFormSave([]);
  return (
    <WriteFormDialog
      isOpen
      onClose={onClose}
      title="Kesinti şablonunu uygula"
      description="Sözleşmede olmayan kesintiler eklenir; yazdığınız oranlar değişmez."
      submitLabel="Uygula"
      isSubmitting={save.isSaving}
      error={save.error}
      onSubmit={async () => {
        let added = 0;
        if (
          await save.run(async () => {
            ({ added } = await call<{ added: number }>(
              "contract.applyDeductionTemplate",
              { contract, template }
            ));
          })
        ) {
          toast.success(
            added === 0
              ? "Eklenecek kesinti yok."
              : `${String(added)} kesinti eklendi; oranları onaylayın.`
          );
          onApplied();
        }
      }}
      testId="template-dialog"
    >
      <Field
        label="Şablon"
        hint={`Bu sözleşme için: ${labelIn(DEDUCTION_TEMPLATES, offered)}`}
      >
        {(control) => (
          <Select
            {...control}
            label="Şablon"
            value={template}
            onChange={setTemplate}
            options={[...DEDUCTION_TEMPLATES]}
          />
        )}
      </Field>
    </WriteFormDialog>
  );
};

/** Kesintiler: what every payment of the contract is taken from, each rate with its source. */
const DeductionsCard = ({
  contract,
  template,
  isReadOnly,
}: {
  readonly contract: Contract;
  readonly template: DeductionTemplate;
  readonly isReadOnly: boolean;
}): ReactElement => {
  const { call } = useEngine();
  const [dialog, setDialog] = useState<
    "add" | "template" | DeductionRow | null
  >(null);
  const load = useLoad(
    () =>
      call<Page<DeductionRow>>("contract.deduction:list", {
        filters: { contract: [contract.id] },
        limit: LIST_LIMIT,
      }),
    [contract.id, contract.version]
  );
  const rows = load.data?.rows ?? [];
  const waiting = rows.filter(({ is_confirmed }) => !is_confirmed).length;
  const close = (): void => setDialog(null);
  const done = (): void => {
    close();
    load.reload();
  };
  const confirm = (): Promise<void> =>
    act(async () => {
      await call("contract.confirmDeductions", { contract: contract.id });
      toast.success("Kesinti oranları onaylandı.");
      load.reload();
    });
  return (
    <TableCard
      title="Kesintiler"
      {...(isReadOnly
        ? {}
        : {
            toolbar: (
              <span className="construction-row-actions">
                <WriteButton
                  type="button"
                  variant={UIVariant.SECONDARY}
                  size={UISize.SMALL}
                  onClick={() => setDialog("template")}
                >
                  Şablonu uygula
                </WriteButton>
                <WriteButton
                  type="button"
                  variant={UIVariant.SECONDARY}
                  size={UISize.SMALL}
                  onClick={() => setDialog("add")}
                >
                  Kesinti ekle
                </WriteButton>
                {waiting > 0 && (
                  <WriteButton
                    type="button"
                    variant={UIVariant.PRIMARY}
                    size={UISize.SMALL}
                    onClick={() => void confirm()}
                  >
                    Oranları onayla
                  </WriteButton>
                )}
              </span>
            ),
          })}
      {...(waiting === 0
        ? {}
        : {
            footer: `${String(waiting)} oran onay bekliyor; sözleşmenizle karşılaştırıp onaylayın.`,
          })}
    >
      <PatternState
        isLoading={load.isLoading && load.data === null}
        error={load.error}
        onRetry={load.reload}
      >
        <DataTable<DeductionRow>
          label="Kesintiler"
          rows={[...rows]}
          getRowKey={(row) => row.id}
          {...(isReadOnly ? {} : { onRowActivate: setDialog })}
          emptyMessage="Bu sözleşmede kesinti yok. Şablonu uygulayın ya da kesintiyi elle ekleyin."
          columns={[
            {
              key: "label",
              label: "Kesinti",
              isAlwaysVisible: true,
              render: (row) => row.label,
            },
            {
              key: "base",
              label: "Neyin üzerinden",
              render: (row) => labelIn(DEDUCTION_BASES, row.base),
            },
            {
              key: "rate",
              label: "Oran",
              isNumeric: true,
              isAlwaysVisible: true,
              render: (row) => rateText(row.rate),
            },
            {
              key: "basis",
              label: "Dayanağı",
              render: (row) => row.basis ?? "",
            },
            {
              key: "confirmed",
              label: "Durum",
              render: (row) => (
                <StatusBadge tone={row.is_confirmed ? "success" : "warning"}>
                  {row.is_confirmed ? "Onaylandı" : "Onay bekliyor"}
                </StatusBadge>
              ),
            },
            ...(isReadOnly
              ? []
              : [
                  {
                    key: "actions",
                    srLabel: "İşlemler",
                    render: (row: DeductionRow) =>
                      row.kind === "advance_offset" ? null : (
                        <RemoveButton
                          channel="contract.deduction"
                          row={row}
                          name={row.label}
                          onRemoved={load.reload}
                        />
                      ),
                  },
                ]),
          ]}
        />
      </PatternState>
      {dialog === "template" && (
        <TemplateDialog
          contract={contract.id}
          offered={template}
          onClose={close}
          onApplied={done}
        />
      )}
      {dialog !== null && dialog !== "template" && (
        <ProgramRecordDialog
          record="deduction"
          row={dialog === "add" ? null : dialog}
          fields={["label", "kind", "base", "rate", "basis"]}
          omitted={["contract"]}
          initial={{ contract: contract.id }}
          title={dialog === "add" ? "Kesinti ekle" : "Kesintiyi düzenle"}
          {...(dialog !== "add" && dialog.kind === "advance_offset"
            ? {
                description:
                  "Avans mahsubunun oranı sözleşmenin bilgilerinden gelir; orada değiştirin.",
              }
            : {})}
          onClose={close}
          onSaved={done}
        />
      )}
    </TableCard>
  );
};

const COEF_SCALE = 6;
const MONEY_SCALE = 2;

/** Fiyat farkı katsayıları: the indices the escalation goes by, together one. */
const CoefficientsCard = ({
  contract,
  coefficients,
  isReadOnly,
  onSaved,
}: {
  readonly contract: string;
  readonly coefficients: readonly Coefficient[];
  readonly isReadOnly: boolean;
  readonly onSaved: () => void;
}): ReactElement => {
  const { call } = useEngine();
  return (
    <DraftSheet<Coefficient>
      label="Fiyat farkı katsayıları"
      title="Fiyat farkı katsayıları"
      lines={coefficients}
      blank={{ symbol: "", index_name: "", coef: 0 }}
      addLabel="Katsayı ekle"
      saveLabel="Katsayıları kaydet"
      savedText="Katsayılar kaydedildi."
      isReadOnly={isReadOnly}
      onSave={async (rows) => {
        await call("contract.saveCoefficients", { contract, rows });
        onSaved();
      }}
      empty={{
        title: "Henüz katsayı yok.",
        description:
          "Sözleşmedeki a, b1, b2, c gibi katsayıları ve endekslerini yazın; toplamları 1 olur.",
      }}
      columns={(rows) => [
        {
          key: "symbol",
          label: "Simge",
          width: "minmax(80px, 0.5fr)",
          render: (row) => row.symbol,
          edit: { text: (row) => row.symbol, parse: parseText },
        },
        {
          key: "index_name",
          label: "Endeks",
          width: "minmax(200px, 3fr)",
          render: (row) => row.index_name,
          edit: { text: (row) => row.index_name, parse: parseText },
        },
        {
          key: "coef",
          label: "Katsayı",
          width: "minmax(120px, 1fr)",
          align: "end",
          render: (row) => (row.coef === 0 ? "" : ratioText(row.coef)),
          edit: {
            text: (row) =>
              row.coef === 0 ? "" : scaledText(row.coef, COEF_SCALE),
            parse: (text) => numberOrZero(text, COEF_SCALE),
          },
          total: ratioText(rows.reduce((sum, { coef }) => sum + coef, 0)),
        },
      ]}
      testId="coefficients"
    />
  );
};

/** An emptied number is none of it. */
const numberOrZero = (
  text: string,
  scale: number
): ReturnType<typeof parseScaled> => {
  const read = parseScaled(text, scale);
  return "value" in read ? { value: read.value ?? 0 } : read;
};

/** İş programı: what is to be made in each month, at the contract's prices. */
const ScheduleTab = ({
  contract,
  schedule,
  isReadOnly,
  onSaved,
}: {
  readonly contract: Contract;
  readonly schedule: readonly ScheduleMonth[];
  readonly isReadOnly: boolean;
  readonly onSaved: () => void;
}): ReactElement => {
  const { call, client } = useEngine();
  const from = (contract["site_handover_on"] ?? contract.signed_on) as string;
  const { due_on } = contract;
  return (
    <DraftSheet<ScheduleMonth>
      label="İş programı"
      lines={schedule}
      blank={{ month: "", planned_amount: 0 }}
      addLabel="Ay ekle"
      saveLabel="İş programını kaydet"
      savedText="İş programı kaydedildi."
      isReadOnly={isReadOnly}
      onSave={async (rows) => {
        await call("contract.saveSchedule", { contract: contract.id, rows });
        onSaved();
      }}
      tools={(fill) => (
        <>
          {due_on !== null && schedule.length === 0 && (
            <Button
              type="button"
              variant={UIVariant.SECONDARY}
              size={UISize.SMALL}
              onClick={() =>
                fill(
                  monthsBetween(from, due_on).map((month) => ({
                    month,
                    planned_amount: 0,
                  }))
                )
              }
            >
              Ayları sözleşme süresinden getir
            </Button>
          )}
          <Button
            type="button"
            variant={UIVariant.SECONDARY}
            size={UISize.SMALL}
            onClick={() => {
              pickColumns(client.transfer, {
                month: ["Ay", "Dönem", "Tarih"],
                planned_amount: ["Planlanan tutar", "Tutar", "İş programı"],
              }).then(
                (rows) => {
                  if (rows === null) return;
                  const read = rows.map((row) => ({
                    month: readMonth(String(row.month ?? "")),
                    planned_amount: fileNumber(row.planned_amount, MONEY_SCALE),
                  }));
                  const kept = read.flatMap(({ month, planned_amount }) =>
                    month === null || planned_amount === null
                      ? []
                      : [{ month, planned_amount }]
                  );
                  fill(kept);
                  if (kept.length < read.length)
                    toast.warning(
                      `${String(read.length - kept.length)} satırın ayı ya da tutarı okunamadı; alınmadı.`
                    );
                },
                (cause: unknown) => {
                  toast.error(sayError(cause));
                }
              );
            }}
          >
            Dosyadan al
          </Button>
        </>
      )}
      empty={{
        title: "Henüz iş programı yok.",
        description:
          "Her ay yapılacak işin tutarını yazın; hakedişte programın gerisinde kalınırsa uyarı çıkar.",
      }}
      footer={(rows) => {
        const rest =
          contract.amount -
          rows.reduce((sum, { planned_amount }) => sum + planned_amount, 0);
        return rest === 0
          ? "İş programı sözleşme bedelini tutuyor."
          : rest > 0
            ? `Sözleşme bedelinin ${moneyText(rest)} kadarı programda yok.`
            : `İş programı sözleşme bedelini ${moneyText(-rest)} aşıyor.`;
      }}
      columns={(rows) => [
        {
          key: "month",
          label: "Ay",
          width: "minmax(140px, 1fr)",
          render: (row) => (row.month === "" ? "" : monthText(row.month)),
          edit: {
            text: (row) => (row.month === "" ? "" : monthText(row.month)),
            parse: (text) => {
              const month = readMonth(text);
              return month === null
                ? { error: "Ayı 11.2026 gibi yazın." }
                : { value: month };
            },
          },
        },
        {
          key: "planned_amount",
          label: "Planlanan iş (KDV hariç)",
          width: "minmax(180px, 1fr)",
          align: "end",
          render: (row) => moneyText(row.planned_amount),
          edit: {
            text: (row) =>
              row.planned_amount === 0
                ? ""
                : scaledText(row.planned_amount, MONEY_SCALE),
            parse: (text) => numberOrZero(text, MONEY_SCALE),
          },
          total: moneyText(
            rows.reduce((sum, { planned_amount }) => sum + planned_amount, 0)
          ),
        },
      ]}
      testId="schedule"
    />
  );
};

export type { Terms };
export { CoefficientsCard, DeductionsCard, ScheduleTab };
