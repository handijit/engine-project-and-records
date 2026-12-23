import type { ProgramPrintable } from "@handijitcom/app-kit";
import { formatDay } from "@handijitcom/app-kit";
import {
  ProgramRecordDialog,
  sayError,
  useDocumentActions,
  useEngine,
  useFormSave,
  useLoad,
} from "@handijitcom/app-kit/program-react";
import {
  DocumentPreview,
  PatternState,
  TableCard,
  WriteButton,
  WriteFormDialog,
} from "@handijitcom/app-kit/react";
import {
  DEDUCTION_KINDS,
  EXTRA_KINDS,
  monthText,
  readMonth,
  reservationText,
} from "@handijitcom/engine-project-and-records";
import type {
  DeductionAmount,
  EscalationRow,
  ExtraKind,
  MissingIndex,
  PaymentCheck,
  PaymentLine,
  PaymentRow,
  PaymentSheet,
  PaymentState,
  PaymentTotals,
} from "@handijitcom/engine-project-and-records";
import {
  Alert,
  Button,
  Checkbox,
  DataTable,
  Field,
  Input,
  MoneyInput,
  Panel,
  ScaledInput,
  Select,
  StatusBadge,
  toast,
  TotalsList,
  UISize,
  UIVariant,
} from "@handijitcom/ui";
import type { ReactElement, ReactNode } from "react";
import { useState } from "react";

import { moneyText, priceText, qtyText, ratioText } from "../kit";
import type { Page } from "../kit";
import type { Extra, Given } from "../parts/payment-given";
import { RemoveButton } from "../parts/small-list";

const MINOR_DIGITS = 2;
const INDEX_DIGITS = 6;
/** The most fields a dialog asks at once (TASARIM section 6). */
const DIALOG_FIELDS = 7;

/** Hesap: from the work made so far to what is paid, each amount by its name. */
const TotalsPanel = ({
  totals,
}: {
  readonly totals: PaymentTotals;
}): ReactElement => (
  <Panel title="Hakediş hesabı">
    <TotalsList
      items={[
        ["Yapılan işin toplamı (A)", totals.a],
        ["Fiyat farkının toplamı (B)", totals.b],
        ["İş ve fiyat farkı (C)", totals.c],
        ["Önceki hakedişlerin toplamı (D)", totals.d],
        ["Bu hakedişin tutarı (E)", totals.e],
        ["KDV (F)", totals.f],
        ["Tahakkuk tutarı (G)", totals.g],
        ["Kesintiler ve mahsuplar (H)", totals.h],
      ]
        .map(([term, amount]) => ({
          term: term as string,
          description: moneyText(amount as number),
          isTotal: false,
        }))
        .concat({
          term: "Ödenecek",
          description: moneyText(totals.payable),
          isTotal: true,
        })}
    />
  </Panel>
);

/** Kontrol listesi: what stops the approval and what to look at, each with where it is put right. */
const ChecksPanel = ({
  checks,
  actionOf,
}: {
  readonly checks: readonly PaymentCheck[];
  readonly actionOf: (check: PaymentCheck) => {
    readonly label: string;
    readonly onClick: () => void;
  } | null;
}): ReactElement => (
  <Panel title="Kontrol listesi">
    {checks.length === 0 ? (
      <p className="construction-note">Eksik ya da uyarı yok.</p>
    ) : (
      <ul className="construction-checks">
        {checks.map((check) => {
          const action = actionOf(check);
          return (
            <li key={`${check.code}-${check.text}`}>
              <StatusBadge
                tone={check.level === "error" ? "danger" : "warning"}
              >
                {check.level === "error" ? "Düzeltin" : "Uyarı"}
              </StatusBadge>
              <span>{check.text}</span>
              {action !== null && (
                <Button
                  type="button"
                  variant={UIVariant.SECONDARY}
                  size={UISize.SMALL}
                  onClick={action.onClick}
                >
                  {action.label}
                </Button>
              )}
            </li>
          );
        })}
      </ul>
    )}
  </Panel>
);

/** Yapılan işler: every line's work and its amount, before, in this period and in all. */
const LinesCard = ({
  lines,
}: {
  readonly lines: readonly PaymentLine[];
}): ReactElement => {
  const qty = (line: PaymentLine, value: number): string =>
    value === 0
      ? ""
      : line.is_shared
        ? `%${qtyText(value)}`
        : `${qtyText(value)} ${line.unit}`;
  return (
    <TableCard
      title="Yapılan işler"
      footer="Miktarlar yeşil defterden gelir; yalnız onaylı ataşmanlar sayılır."
    >
      <DataTable<PaymentLine>
        label="Yapılan işler"
        rows={[...lines]}
        getRowKey={(row) => row.id}
        emptyMessage="Dönem sonuna kadar onaylı ataşman yok."
        columns={[
          {
            key: "code",
            label: "Poz no",
            isAlwaysVisible: true,
            render: (row) => row.code,
          },
          {
            key: "description",
            label: "Tanım",
            render: (row) => row.description,
          },
          {
            key: "prev",
            label: "Önceki",
            isNumeric: true,
            render: (row) => qty(row, row.prev),
          },
          {
            key: "period",
            label: "Bu dönem",
            isNumeric: true,
            render: (row) => qty(row, row.period),
          },
          {
            key: "cum",
            label: "Toplam",
            isNumeric: true,
            render: (row) => qty(row, row.cum),
          },
          {
            key: "price",
            label: "Birim fiyat (TL)",
            isNumeric: true,
            render: (row) => (row.is_shared ? "" : priceText(row.unit_price)),
          },
          {
            key: "amount",
            label: "Bu dönemin tutarı",
            isMoney: true,
            isAlwaysVisible: true,
            render: (row) => moneyText(row.cum_amount - row.prev_amount),
          },
          {
            key: "total",
            label: "Toplam tutar",
            isMoney: true,
            render: (row) => moneyText(row.cum_amount),
          },
        ]}
      />
    </TableCard>
  );
};

/** Endeksleri yaz: the values the price difference waits for. */
const IndicesDialog = ({
  missing,
  onClose,
  onSaved,
}: {
  readonly missing: readonly MissingIndex[];
  readonly onClose: () => void;
  readonly onSaved: () => void;
}): ReactElement => {
  const { call } = useEngine();
  const keyOf = ({ index_name, month }: MissingIndex): string =>
    `${index_name}|${month}`;
  const [wanted] = useState(() => {
    const all = [...new Map(missing.map((one) => [keyOf(one), one])).values()];
    return { asked: all.slice(0, DIALOG_FIELDS), count: all.length };
  });
  const { asked, count } = wanted;
  const [values, setValues] = useState<Readonly<Record<string, number | null>>>(
    {}
  );
  // A value already written is not written again when a later one is refused.
  const [written, setWritten] = useState<readonly string[]>([]);
  const save = useFormSave(asked.map(keyOf));
  const left = asked.filter((one) => !written.includes(keyOf(one)));
  return (
    <WriteFormDialog
      isOpen
      onClose={onClose}
      title="Endeksleri yaz"
      submitLabel="Kaydet"
      description={`TÜİK’in yayımladığı değerleri yazın; öbür hakedişler de bunları kullanır.${
        count > asked.length
          ? ` Kalan ${String(count - asked.length)} değer kaydettikten sonra sorulur.`
          : ""
      }`}
      isSubmitting={save.isSaving}
      error={save.error}
      onSubmit={async () => {
        const isDone = await save.run(
          async () => {
            for (const one of left) {
              await call("pricebook.index-value:save", {
                index_name: one.index_name,
                month: monthText(one.month),
                value: values[keyOf(one)],
              });
              setWritten((all) => [...all, keyOf(one)]);
            }
          },
          left.flatMap((one) =>
            (values[keyOf(one)] ?? 0) > 0
              ? []
              : [{ field: keyOf(one), message: "Endeksin değerini yazın." }]
          )
        );
        if (isDone) onSaved();
      }}
      testId="indices-dialog"
    >
      {left.map((one) => (
        <Field
          key={keyOf(one)}
          label={`${one.index_name}, ${monthText(one.month)}`}
          isRequired
          error={save.fieldError(keyOf(one))}
        >
          {(control) => (
            <ScaledInput
              {...control}
              scaleDigits={INDEX_DIGITS}
              min={0}
              value={values[keyOf(one)] ?? null}
              onChange={(value) =>
                setValues((all) => ({ ...all, [keyOf(one)]: value }))
              }
            />
          )}
        </Field>
      ))}
    </WriteFormDialog>
  );
};

type MonthGiven = Given["months"][number];

/** A month of the price difference: whose indices count, or that it is put off. */
const MonthDialog = ({
  row,
  onClose,
  onChange,
}: {
  readonly row: MonthGiven;
  readonly onClose: () => void;
  readonly onChange: (row: MonthGiven) => void;
}): ReactElement => {
  const [index, setIndex] = useState(monthText(row.index_month));
  const [isDeferred, setDeferred] = useState(row.is_deferred);
  const save = useFormSave(["index_month"]);
  return (
    <WriteFormDialog
      isOpen
      onClose={onClose}
      title={`${monthText(row.month)} işinin fiyat farkı`}
      submitLabel="Uygula"
      isSubmitting={save.isSaving}
      error={save.error}
      onSubmit={async () => {
        const index_month = readMonth(index);
        const isDone = await save.run(
          () => Promise.resolve(),
          index_month === null
            ? [{ field: "index_month", message: "Ayı 11.2026 gibi yazın." }]
            : []
        );
        if (isDone && index_month !== null)
          onChange({ ...row, index_month, is_deferred: isDeferred });
      }}
      testId="month-dialog"
    >
      <Field
        label="Endeksi kullanılacak ay"
        isRequired
        hint="İşin yapıldığı aydır. Ayın endeksi henüz yayımlanmadıysa ya da iş programının gerisindeyseniz başka ay yazabilirsiniz."
        error={save.fieldError("index_month")}
      >
        {(control) => (
          <Input
            {...control}
            value={index}
            onChange={(event) => setIndex(event.target.value)}
          />
        )}
      </Field>
      <Checkbox
        label="Fiyat farkını sonraya bırak"
        hint="Bu hakediş farksız çıkar. Endeks yazılınca fark, sonraki hakedişe ayrı satır olarak girer."
        checked={isDeferred}
        onChange={(event) => setDeferred(event.target.checked)}
      />
    </WriteFormDialog>
  );
};

/** İşi aylara dağıt: how much of the period's work each month made. */
const WorkDialog = ({
  months,
  onClose,
  onChange,
}: {
  readonly months: readonly MonthGiven[];
  readonly onClose: () => void;
  readonly onChange: (months: readonly MonthGiven[]) => void;
}): ReactElement => {
  const [works, setWorks] = useState(months.map(({ work }) => work));
  const save = useFormSave([]);
  const sumOf = (all: readonly (number | null)[]): number =>
    all.reduce<number>((total, work) => total + (work ?? 0), 0);
  const total = sumOf(months.map(({ work }) => work));
  const rest = total - sumOf(works);
  return (
    <WriteFormDialog
      isOpen
      onClose={onClose}
      title="İşi aylara dağıt"
      description={`Bu dönemin işi ${moneyText(total)}. Program ataşman tarihlerine göre dağıtır; değiştirebilirsiniz.`}
      submitLabel="Uygula"
      isSubmitting={save.isSaving}
      error={save.error}
      onSubmit={async () => {
        const isDone = await save.run(
          () => Promise.resolve(),
          rest === 0
            ? []
            : [
                {
                  field: "",
                  message:
                    rest > 0
                      ? `Ayların toplamı ${moneyText(rest)} eksik.`
                      : `Ayların toplamı ${moneyText(-rest)} fazla.`,
                },
              ]
        );
        if (isDone)
          onChange(
            months.map((row, index) => ({ ...row, work: works[index] ?? 0 }))
          );
      }}
      testId="work-dialog"
    >
      {months.map(({ month }, index) => (
        <Field key={month} label={monthText(month)}>
          {(control) => (
            <MoneyInput
              {...control}
              minorDigits={MINOR_DIGITS}
              currency="TL"
              min={-Number.MAX_SAFE_INTEGER}
              value={works[index] ?? null}
              onChange={(value) =>
                setWorks((all) =>
                  all.map((work, at) => (at === index ? value : work))
                )
              }
            />
          )}
        </Field>
      ))}
    </WriteFormDialog>
  );
};

/** Fiyat farkı: each month's work, its coefficient and what it adds. */
const EscalationCard = ({
  rows,
  missing,
  given,
  onChange,
  onIndices,
}: {
  readonly rows: readonly EscalationRow[];
  readonly missing: readonly MissingIndex[];
  readonly given: Given;
  /** Takes what is changed; none once the payment is approved. */
  readonly onChange: ((given: Given) => void) | null;
  readonly onIndices: () => void;
}): ReactElement => {
  const [dialog, setDialog] = useState<MonthGiven | "work" | null>(null);
  const isOpen = onChange !== null;
  const stateOf = (
    row: EscalationRow
  ): { readonly tone: "danger" | "info" | "success"; readonly text: string } =>
    row.settles_id !== null
      ? { tone: "info", text: "Önceden bırakılan" }
      : row.status === "deferred"
        ? { tone: "info", text: "Sonraya bırakıldı" }
        : row.pn === null && row.work_amount !== 0
          ? { tone: "danger", text: "Endeks yok" }
          : { tone: "success", text: "Hesaplandı" };
  const change = (months: readonly MonthGiven[]): void => {
    setDialog(null);
    onChange?.({ ...given, months });
  };
  return (
    <TableCard
      title="Fiyat farkı"
      footer="Fark = (ayın işi − avans mahsubu) × B × (Pn − 1). Pn 1’den küçükse avans düşülmez."
      {...(isOpen && (missing.length > 0 || given.months.length > 1)
        ? {
            toolbar: (
              <span className="construction-row-actions">
                {given.months.length > 1 &&
                  given.months.length <= DIALOG_FIELDS && (
                    <WriteButton
                      type="button"
                      variant={UIVariant.SECONDARY}
                      size={UISize.SMALL}
                      onClick={() => setDialog("work")}
                    >
                      İşi aylara dağıt
                    </WriteButton>
                  )}
                {missing.length > 0 && (
                  <WriteButton
                    type="button"
                    variant={UIVariant.PRIMARY}
                    size={UISize.SMALL}
                    onClick={onIndices}
                  >
                    Endeksleri yaz
                  </WriteButton>
                )}
              </span>
            ),
          }
        : {})}
    >
      <DataTable<EscalationRow>
        label="Fiyat farkı"
        rows={[...rows]}
        getRowKey={(row) => `${row.work_month}-${row.settles_id ?? ""}`}
        emptyMessage="Fiyat farkının katsayıları yazılmadı; sözleşmenin özetinde yazın."
        columns={[
          {
            key: "month",
            label: "İşin ayı",
            isAlwaysVisible: true,
            render: (row) => monthText(row.work_month),
          },
          {
            key: "index",
            label: "Endeks ayı",
            render: (row) => monthText(row.index_month),
          },
          {
            key: "work",
            label: "Ayın işi",
            isMoney: true,
            render: (row) => moneyText(row.work_amount),
          },
          {
            key: "advance",
            label: "Avans mahsubu",
            isMoney: true,
            render: (row) => moneyText(row.advance_amount),
          },
          {
            key: "b",
            label: "B",
            isNumeric: true,
            render: (row) => ratioText(row.b),
          },
          {
            key: "pn",
            label: "Pn",
            isNumeric: true,
            render: (row) => (row.pn === null ? "" : ratioText(row.pn)),
          },
          {
            key: "state",
            label: "Durum",
            render: (row) => {
              const { text, tone } = stateOf(row);
              return <StatusBadge tone={tone}>{text}</StatusBadge>;
            },
          },
          {
            key: "amount",
            label: "Fiyat farkı",
            isMoney: true,
            isAlwaysVisible: true,
            render: (row) => (row.amount === null ? "" : moneyText(row.amount)),
          },
          ...(isOpen
            ? [
                {
                  key: "actions",
                  srLabel: "İşlemler",
                  render: (row: EscalationRow): ReactNode => {
                    const month = given.months.find(
                      (one) => one.month === row.work_month
                    );
                    return row.settles_id !== null ||
                      month === undefined ? null : (
                      <WriteButton
                        type="button"
                        variant={UIVariant.SECONDARY}
                        size={UISize.XSMALL}
                        aria-label={`${monthText(row.work_month)}: düzenle`}
                        onClick={() => setDialog(month)}
                      >
                        Düzenle
                      </WriteButton>
                    );
                  },
                },
              ]
            : []),
        ]}
      />
      {dialog === "work" && (
        <WorkDialog
          months={given.months}
          onClose={() => setDialog(null)}
          onChange={change}
        />
      )}
      {dialog !== null && dialog !== "work" && (
        <MonthDialog
          row={dialog}
          onClose={() => setDialog(null)}
          onChange={(row) =>
            change(
              given.months.map((one) => (one.month === row.month ? row : one))
            )
          }
        />
      )}
    </TableCard>
  );
};

/** The amount a deduction of the contract is taken of, when the payment cannot say it. */
const EnteredDialog = ({
  row,
  onClose,
  onChange,
}: {
  readonly row: DeductionAmount;
  readonly onClose: () => void;
  readonly onChange: (amount: number) => void;
}): ReactElement => {
  const [amount, setAmount] = useState<number | null>(row.entered_amount);
  const save = useFormSave([]);
  return (
    <WriteFormDialog
      isOpen
      onClose={onClose}
      title={row.label}
      submitLabel="Uygula"
      isSubmitting={save.isSaving}
      error={save.error}
      onSubmit={async () => {
        if (await save.run(() => Promise.resolve())) onChange(amount ?? 0);
      }}
      testId="entered-dialog"
    >
      <Field
        label={row.rate === null ? "Kesilecek tutar" : "Oranın uygulanacağı iş"}
        hint={
          row.rate === null
            ? "Bu hakedişten kesilecek tutarı yazın; kesilmeyecekse boş bırakın."
            : `Sözleşme fiyatlarıyla yazın; bunun %${qtyText(row.rate)} kadarı kesilir.`
        }
      >
        {(control) => (
          <MoneyInput
            {...control}
            minorDigits={MINOR_DIGITS}
            currency="TL"
            min={0}
            value={amount}
            onChange={setAmount}
          />
        )}
      </Field>
    </WriteFormDialog>
  );
};

const KIND_CHOICES = DEDUCTION_KINDS.filter(
  ({ value }) =>
    value !== "refund" && (EXTRA_KINDS as readonly string[]).includes(value)
);

/** Kesinti ekle, Kesileni iade et: a deduction of this payment alone, with its reason. */
const ExtraDialog = ({
  isRefund,
  withheld,
  used,
  onClose,
  onAdd,
}: {
  readonly isRefund: boolean;
  /** What each deduction keeps back; the refunds of this payment are out of it. */
  readonly withheld: PaymentSheet["withheld"];
  /** The names the payment's deductions have. */
  readonly used: readonly string[];
  readonly onClose: () => void;
  readonly onAdd: (extra: Extra) => void;
}): ReactElement => {
  const [kind, setKind] = useState<string>(isRefund ? "refund" : "penalty");
  const [of, setOf] = useState(isRefund ? (withheld[0]?.label ?? "") : "");
  const [label, setLabel] = useState("");
  const [amount, setAmount] = useState<number | null>(null);
  const [note, setNote] = useState("");
  const save = useFormSave(["label", "amount", "note"]);
  const kept = withheld.find((one) => one.label === of)?.amount ?? 0;
  const name = isRefund ? `${of} iadesi` : label.trim();
  return (
    <WriteFormDialog
      isOpen
      onClose={onClose}
      title={isRefund ? "Kesileni iade et" : "Kesinti ekle"}
      description={
        isRefund
          ? "Önceki hakedişlerde kesilen tutar, bu hakedişte eksi kesinti olarak yazılır."
          : "Yalnız bu hakedişten kesilir. Her hakedişten kesilecekse sözleşmeye ekleyin."
      }
      submitLabel={isRefund ? "İade et" : "Ekle"}
      isSubmitting={save.isSaving}
      error={save.error}
      onSubmit={async () => {
        const isDone = await save.run(
          () => Promise.resolve(),
          [
            ...(name === ""
              ? [{ field: "label", message: "Kesintinin adını yazın." }]
              : used.includes(name)
                ? [
                    {
                      field: isRefund ? "amount" : "label",
                      message: isRefund
                        ? "Bu kesintinin iadesi bu hakedişte var; önce onu silin."
                        : "Bu adla bir kesinti var; başka bir ad yazın.",
                    },
                  ]
                : []),
            ...((amount ?? 0) <= 0
              ? [{ field: "amount", message: "Tutarı yazın." }]
              : isRefund && (amount as number) > kept
                ? [
                    {
                      field: "amount",
                      message: `En çok ${moneyText(kept)} iade edebilirsiniz.`,
                    },
                  ]
                : []),
            ...(note.trim() === ""
              ? [{ field: "note", message: "Nedenini yazın." }]
              : []),
          ]
        );
        if (isDone)
          onAdd({
            kind: kind as ExtraKind,
            label: name,
            amount: amount as number,
            note: note.trim(),
            refund_of: of,
          });
      }}
      testId="extra-dialog"
    >
      {isRefund ? (
        <Field
          label="İade edilecek kesinti"
          isRequired
          hint={`Bugüne kadar kesilen: ${moneyText(kept)}`}
        >
          {(control) => (
            <Select
              {...control}
              label="İade edilecek kesinti"
              value={of}
              onChange={setOf}
              options={withheld.map((one) => ({
                value: one.label,
                label: one.label,
              }))}
            />
          )}
        </Field>
      ) : (
        <>
          <Field label="Tür" isRequired>
            {(control) => (
              <Select
                {...control}
                label="Tür"
                value={kind}
                onChange={setKind}
                options={[...KIND_CHOICES]}
              />
            )}
          </Field>
          <Field
            label="Kesintinin adı"
            isRequired
            hint="Hakediş raporunda böyle yazar."
            error={save.fieldError("label")}
          >
            {(control) => (
              <Input
                {...control}
                maxLength={120}
                value={label}
                onChange={(event) => setLabel(event.target.value)}
              />
            )}
          </Field>
        </>
      )}
      <Field label="Tutar" isRequired error={save.fieldError("amount")}>
        {(control) => (
          <MoneyInput
            {...control}
            minorDigits={MINOR_DIGITS}
            currency="TL"
            min={0}
            value={amount}
            onChange={setAmount}
          />
        )}
      </Field>
      <Field label="Nedeni" isRequired error={save.fieldError("note")}>
        {(control) => (
          <Input
            {...control}
            maxLength={500}
            value={note}
            onChange={(event) => setNote(event.target.value)}
          />
        )}
      </Field>
    </WriteFormDialog>
  );
};

/** Kesintiler: what the contract takes of this payment, and what is written into it alone. */
const PaymentDeductions = ({
  sheet: { deductions, totals, withheld },
  given,
  onChange,
}: {
  readonly sheet: PaymentSheet;
  readonly given: Given;
  readonly onChange: ((given: Given) => void) | null;
}): ReactElement => {
  const [dialog, setDialog] = useState<
    DeductionAmount | "extra" | "refund" | null
  >(null);
  const isOpen = onChange !== null;
  const close = (): void => setDialog(null);
  const change = (next: Partial<Given>): void => {
    close();
    onChange?.({ ...given, ...next });
  };
  return (
    <TableCard
      title="Kesintiler ve mahsuplar"
      footer={`Toplam ${moneyText(totals.h)}`}
      {...(isOpen
        ? {
            toolbar: (
              <span className="construction-row-actions">
                {withheld.length > 0 && (
                  <WriteButton
                    type="button"
                    variant={UIVariant.SECONDARY}
                    size={UISize.SMALL}
                    onClick={() => setDialog("refund")}
                  >
                    Kesileni iade et
                  </WriteButton>
                )}
                <WriteButton
                  type="button"
                  variant={UIVariant.SECONDARY}
                  size={UISize.SMALL}
                  onClick={() => setDialog("extra")}
                >
                  Kesinti ekle
                </WriteButton>
              </span>
            ),
          }
        : {})}
    >
      <DataTable<DeductionAmount>
        label="Kesintiler ve mahsuplar"
        rows={[...deductions]}
        getRowKey={(row) => row.deduction_def_id ?? row.label}
        emptyMessage="Bu hakedişte kesinti yok."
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
            isMoney: true,
            render: (row) =>
              row.base_amount === null || row.rate === null
                ? ""
                : moneyText(row.base_amount),
          },
          {
            key: "rate",
            label: "Oran",
            isNumeric: true,
            render: (row) => (row.rate === null ? "" : `%${qtyText(row.rate)}`),
          },
          { key: "note", label: "Nedeni", render: (row) => row.note },
          {
            key: "amount",
            label: "Tutar",
            isMoney: true,
            isAlwaysVisible: true,
            render: (row) => moneyText(row.amount),
          },
          ...(isOpen
            ? [
                {
                  key: "actions",
                  srLabel: "İşlemler",
                  render: (row: DeductionAmount): ReactNode =>
                    row.deduction_def_id === null ? (
                      <WriteButton
                        type="button"
                        variant={UIVariant.SECONDARY}
                        size={UISize.XSMALL}
                        aria-label={`${row.label}: çıkar`}
                        onClick={() =>
                          change({
                            extras: given.extras.filter(
                              ({ label }) => label !== row.label
                            ),
                          })
                        }
                      >
                        Çıkar
                      </WriteButton>
                    ) : row.entered_amount === null ? null : (
                      <WriteButton
                        type="button"
                        variant={UIVariant.SECONDARY}
                        size={UISize.XSMALL}
                        aria-label={`${row.label}: tutarı yaz`}
                        onClick={() => setDialog(row)}
                      >
                        Tutarı yaz
                      </WriteButton>
                    ),
                },
              ]
            : []),
        ]}
      />
      {(dialog === "extra" || dialog === "refund") && (
        <ExtraDialog
          isRefund={dialog === "refund"}
          withheld={withheld}
          used={deductions.map(({ label }) => label)}
          onClose={close}
          onAdd={(extra) => change({ extras: [...given.extras, extra] })}
        />
      )}
      {dialog !== null && dialog !== "extra" && dialog !== "refund" && (
        <EnteredDialog
          row={dialog}
          onClose={close}
          onChange={(amount) =>
            change({
              entered: given.entered.map((one) =>
                one.deduction === dialog.deduction_def_id
                  ? { ...one, amount }
                  : one
              ),
            })
          }
        />
      )}
    </TableCard>
  );
};

type Objection = Readonly<Record<string, unknown>> & {
  readonly id: string;
  readonly version: number;
  readonly petition_on: string;
  readonly subject: string;
  readonly claimed_amount: number | null;
  readonly reason: string;
  readonly closed_on: string | null;
  /** The report was approved with it. */
  readonly is_in_report: boolean;
  readonly is_printed: boolean;
  /** The day of the petition written in its place. */
  readonly replaced_on: string | null;
};

const copySentence = async (text: string): Promise<void> => {
  try {
    await navigator.clipboard.writeText(text);
    toast.success("Cümle kopyalandı.");
  } catch {
    toast.error("Kopyalanamadı. Cümleyi seçip kendiniz kopyalayın.");
  }
};

/** The sentence of a petition the approved report does not carry: it is written by hand. */
const HandSentence = ({ text }: { readonly text: string }): ReactElement => (
  <Alert tone="info" title="Onaylı rapor değişmez">
    <p>Raporu imzalarken şu cümleyi yazabilirsiniz:</p>
    <p>
      <strong>{text}</strong>
    </p>
    <Button
      type="button"
      variant={UIVariant.SECONDARY}
      size={UISize.SMALL}
      onClick={() => void copySentence(text)}
    >
      Cümleyi kopyala
    </Button>
  </Alert>
);

/**
 * A petition as it prints. Once it goes to the printer or a PDF it is kept as it is; a look at it
 * alone keeps nothing.
 */
const PetitionPreview = ({
  id,
  document,
  onClose,
  onPrinted,
}: {
  readonly id: string;
  readonly document: ProgramPrintable;
  readonly onClose: () => void;
  readonly onPrinted: () => void;
}): ReactElement => {
  const { call } = useEngine();
  const actions = useDocumentActions();
  const keep = async (): Promise<void> => {
    try {
      await call("payment.petitionPrinted", { id });
      onPrinted();
    } catch (cause) {
      toast.error(sayError(cause));
    }
  };
  return (
    <DocumentPreview
      isOpen
      title={document.title}
      document={document}
      fileName={document.title}
      {...actions}
      onPrint={async (request) => {
        const answer = await actions.onPrint(request);
        if (answer.printed) await keep();
        return answer;
      }}
      onSavePdf={async (request) => {
        const answer = await actions.onSavePdf(request);
        if (answer.fileName !== null) await keep();
        return answer;
      }}
      onClose={onClose}
      testId="petition-preview"
    />
  );
};

const objectionState = ({
  closed_on,
  replaced_on,
}: Objection): {
  readonly tone: "neutral" | "success" | "warning";
  readonly text: string;
} =>
  replaced_on !== null
    ? {
        tone: "neutral",
        text: `Yerine ${formatDay(replaced_on)} tarihli dilekçe yazıldı`,
      }
    : closed_on === null
      ? { tone: "warning", text: "Sonuç bekliyor" }
      : { tone: "success", text: `Sonuçlandı, ${formatDay(closed_on)}` };

const PETITION_FIELDS = ["petition_on", "subject", "claimed_amount", "reason"];
const RESULT_FIELDS = ["closed_on", "result"];

/** İtirazlar: the petitions against a payment and how they ended. */
const ObjectionsCard = ({
  payment,
  role,
  status,
  isReadOnly,
  onChanged,
}: {
  readonly payment: string;
  readonly role: PaymentRow["contract_role"];
  readonly status: PaymentState;
  /** The contract is closed. */
  readonly isReadOnly: boolean;
  readonly onChanged: () => void;
}): ReactElement => {
  const { call, client } = useEngine();
  const [dialog, setDialog] = useState<Objection | "add" | null>(null);
  /** The printed petition a new one is written in the place of. */
  const [replaced, setReplaced] = useState<Objection | null>(null);
  const [petition, setPetition] = useState<{
    readonly id: string;
    readonly document: ProgramPrintable;
  } | null>(null);
  const load = useLoad(
    async () => ({
      ...(await call<Page<Objection>>("payment.objection:list", {
        filters: { payment: [payment] },
        limit: 100,
      })),
      status,
    }),
    [payment, status]
  );
  const done = (): void => {
    setDialog(null);
    setReplaced(null);
    load.reload();
    onChanged();
  };
  const show = async (id: string): Promise<void> => {
    try {
      const { document, error } = await client.outputs.render([
        { output: "objection", record: id },
      ]);
      if (document === null) toast.error(error ?? "Dilekçe hazırlanamadı.");
      else setPetition({ id, document });
    } catch (cause) {
      toast.error(sayError(cause));
    }
  };
  const isKept = (row: Objection): boolean =>
    row.is_printed || row.is_in_report;
  const isDraft = status === "draft";
  const isApproved = status === "approved";
  const add = isApproved ? "İtiraz yaz" : "İtirazım var";
  // The rows as they were read before the approval do not say what the report was kept with.
  const byHand =
    load.data?.status === "approved"
      ? load.data.rows.filter(
          ({ closed_on, is_in_report, replaced_on }) =>
            !is_in_report && closed_on === null && replaced_on === null
        )
      : [];
  return (
    <>
      {byHand.map(({ id, petition_on }) => (
        <HandSentence key={id} text={reservationText(role, petition_on)} />
      ))}
      <TableCard
        title="İtirazlar"
        footer={
          isApproved
            ? "Onaydan sonra yazılan dilekçe ayrı belgedir; rapor onaylandığı gibi kalır. Basılan dilekçe değişmez, düzeltmesi yeni dilekçedir."
            : "Onaydan önce yazılan itirazın ihtirazi kayıt cümlesi, onayla birlikte rapora girer. Basılan dilekçe değişmez, düzeltmesi yeni dilekçedir."
        }
        {...(isDraft || isReadOnly
          ? {}
          : {
              toolbar: (
                <WriteButton
                  type="button"
                  variant={UIVariant.SECONDARY}
                  size={UISize.SMALL}
                  onClick={() => setDialog("add")}
                >
                  {add}
                </WriteButton>
              ),
            })}
      >
        <PatternState
          isLoading={load.isLoading && load.data === null}
          error={load.error === null ? null : sayError(load.error)}
          onRetry={load.reload}
        >
          <DataTable<Objection>
            label="İtirazlar"
            rows={[...(load.data?.rows ?? [])]}
            getRowKey={(row) => row.id}
            {...(isReadOnly
              ? {}
              : {
                  // One another was written in the place of is only read.
                  onRowActivate: (row: Objection) => {
                    if (row.replaced_on === null) setDialog(row);
                  },
                })}
            emptyMessage={
              isDraft
                ? "İtiraz, hesaplanmış hakedişe yazılır."
                : "Bu hakedişe itiraz yok."
            }
            columns={[
              {
                key: "day",
                label: "Dilekçe tarihi",
                render: (row) => formatDay(row.petition_on),
              },
              {
                key: "subject",
                label: "İtiraz edilen kalem",
                isAlwaysVisible: true,
                render: (row) => row.subject,
              },
              {
                key: "amount",
                label: "Olması gereken tutar",
                isMoney: true,
                render: (row) =>
                  row.claimed_amount === null
                    ? ""
                    : moneyText(row.claimed_amount),
              },
              {
                key: "state",
                label: "Durum",
                render: (row) => {
                  const { text, tone } = objectionState(row);
                  return <StatusBadge tone={tone}>{text}</StatusBadge>;
                },
              },
              {
                key: "actions",
                srLabel: "İşlemler",
                render: (row) => (
                  <span className="construction-row-actions">
                    <Button
                      type="button"
                      variant={UIVariant.SECONDARY}
                      size={UISize.XSMALL}
                      onClick={(event) => {
                        event.stopPropagation();
                        void show(row.id);
                      }}
                    >
                      Dilekçeyi yazdır
                    </Button>
                    {!isReadOnly &&
                      isKept(row) &&
                      row.closed_on === null &&
                      row.replaced_on === null && (
                        <WriteButton
                          type="button"
                          variant={UIVariant.SECONDARY}
                          size={UISize.XSMALL}
                          onClick={(event) => {
                            event.stopPropagation();
                            setReplaced(row);
                          }}
                        >
                          Yerine yenisini yaz
                        </WriteButton>
                      )}
                    {!isReadOnly && !isKept(row) && (
                      <RemoveButton
                        channel="payment.objection"
                        row={row}
                        name={row.subject}
                        onRemoved={done}
                      />
                    )}
                  </span>
                ),
              },
            ]}
          />
        </PatternState>
        {dialog !== null && (
          <ProgramRecordDialog
            record="objection"
            row={dialog === "add" ? null : dialog}
            fields={
              dialog === "add"
                ? PETITION_FIELDS
                : isKept(dialog)
                  ? RESULT_FIELDS
                  : [...PETITION_FIELDS, ...RESULT_FIELDS]
            }
            omitted={["payment", "replaces"]}
            initial={{ payment }}
            title={
              dialog === "add"
                ? add
                : isKept(dialog)
                  ? "Sonucu yaz"
                  : "İtirazı düzenle"
            }
            onClose={() => setDialog(null)}
            onSaved={done}
          />
        )}
        {replaced !== null && (
          <ProgramRecordDialog
            record="objection"
            fields={PETITION_FIELDS}
            omitted={["payment", "replaces"]}
            initial={{
              payment,
              replaces: replaced.id,
              subject: replaced.subject,
              claimed_amount: replaced.claimed_amount,
              reason: replaced.reason,
            }}
            title="Yerine yenisini yaz"
            onClose={() => setReplaced(null)}
            onSaved={done}
          />
        )}
        {petition !== null && (
          <PetitionPreview
            {...petition}
            onClose={() => setPetition(null)}
            onPrinted={() => {
              load.reload();
              onChanged();
            }}
          />
        )}
      </TableCard>
    </>
  );
};

export {
  ChecksPanel,
  EscalationCard,
  IndicesDialog,
  LinesCard,
  ObjectionsCard,
  PaymentDeductions,
  TotalsPanel,
};
