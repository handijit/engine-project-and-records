import {
  sayError,
  useEngine,
  useLoad,
} from "@handijitcom/app-kit/program-react";
import type { GridColumn } from "@handijitcom/app-kit/react";
import {
  LeaveQuestion,
  Page as Screen,
  PatternState,
  TableCard,
  useNavigation,
  WriteButton,
} from "@handijitcom/app-kit/react";
import { doneAmount, isShared } from "@handijitcom/engine-project-and-records";
import type { ContractLine } from "@handijitcom/engine-project-and-records";
import type { FieldDef } from "@handijitcom/engine-kit";
import { Button, Panel, toast, UISize, UIVariant } from "@handijitcom/ui";
import type { ReactElement } from "react";
import { useState } from "react";

import {
  moneyText,
  priceText,
  qtyText,
  refusedFields,
  useLanding,
} from "../kit";
import { pickColumns } from "../parts/pick-file";
import { useFields } from "../parts/record-fields";
import { cellText, fileNumber, parseCell, Sheet } from "../parts/sheet";
import type { Route } from "../routes";
import type { Contract } from "./ContractsPage";

const FIELDS: Readonly<Record<string, FieldDef>> = {
  no: {
    kind: "integer",
    label: "Son hakedişin numarası",
    required: true,
    min: 1,
    max: 9999,
  },
  periodEnd: { kind: "date", label: "Dönem sonu", required: true },
  a: {
    kind: "number",
    scale: "kurus",
    label: "Yapılan işin toplamı (A)",
    required: true,
    min: 0,
  },
  b: {
    kind: "number",
    scale: "kurus",
    label: "Fiyat farkının toplamı (B)",
    default: 0,
  },
  advance: {
    kind: "number",
    scale: "kurus",
    label: "Mahsup edilen avans",
    default: 0,
    min: 0,
  },
};

type Row = ContractLine & { readonly done: number };

const lower = (code: string): string => code.trim().toLocaleLowerCase("tr");

const OpeningForm = ({
  contract,
  lines,
}: {
  readonly contract: Contract;
  readonly lines: readonly ContractLine[];
}): ReactElement => {
  const { call, client } = useEngine();
  const navigation = useNavigation<Route>();
  const land = useLanding();
  const form = useFields({ fields: FIELDS });
  const [done, setDone] = useState<Readonly<Record<string, number>>>({});
  const [errors, setErrors] = useState<Readonly<Record<string, string>>>({});
  const [isSaving, setSaving] = useState(false);
  const rows: readonly Row[] = lines.map((line) => ({
    ...line,
    done: done[line.id] ?? 0,
  }));
  const amountOf = (row: Row): number => doneAmount(contract, row, row.done);
  const total = rows.reduce((sum, row) => sum + amountOf(row), 0);
  const written = form.values["a"];
  const difference = typeof written === "number" ? total - written : null;
  const isDirty = form.isDirty || Object.keys(done).length > 0;
  const fields = Object.keys(FIELDS).filter(
    (field) =>
      (field !== "advance" || contract.advance_amount > 0) &&
      (field !== "b" || contract.price_escalation)
  );
  const back = (): void =>
    navigation.replace({ view: "contract", id: contract.id, tab: "payments" });
  const read = async (): Promise<void> => {
    try {
      const cells = await pickColumns(client.transfer, {
        code: ["Poz no", "Poz", "No", "Sıra no"],
        done: [
          "Kümülatif",
          "Kümülatif miktar",
          "Toplam miktar",
          "Gerçekleşme",
          "Yapılan",
        ],
      });
      if (cells === null) return;
      const found: Record<string, number> = {};
      const left: string[] = [];
      for (const { code, done: cell } of cells) {
        const name = String(code ?? "").trim();
        if (name === "") continue;
        // A number the contract has in two groups is written by hand: the file does not say which.
        const own = lines.filter((line) => lower(line.code) === lower(name));
        const value = fileNumber(cell, 4);
        if (own.length === 1 && value !== null)
          found[(own[0] as ContractLine).id] = value;
        else left.push(name);
      }
      setDone((kept) => ({ ...kept, ...found }));
      setErrors({});
      toast.success(
        `${String(Object.keys(found).length)} kalemin kümülatifi alındı.`
      );
      if (left.length > 0)
        toast.warning(
          `Eşleşmeyen ${String(left.length)} satır alınmadı: ${left.slice(0, 5).join(", ")}${left.length > 5 ? "…" : ""}`
        );
    } catch (cause) {
      toast.error(sayError(cause));
    }
  };
  const save = async (): Promise<void> => {
    const problem = form.check(fields);
    if (problem !== null) {
      toast.error(problem);
      return;
    }
    const { a, advance, b, no, periodEnd } = form.toSave();
    setSaving(true);
    try {
      await call("contract.importPriorCumulatives", {
        contract: contract.id,
        no,
        periodEnd,
        a,
        b: b ?? 0,
        advance: advance ?? 0,
        lines: rows
          .filter((row) => row.done > 0)
          .map((row) => ({ line: row.id, done: row.done })),
      });
      toast.success("Önceki hakedişler kaydedildi.");
      land({ view: "contract", id: contract.id, tab: "payments" }, "replace");
    } catch (cause) {
      toast.error(sayError(cause));
      const refused = refusedFields(cause);
      form.refuse(refused);
      setErrors(
        Object.fromEntries(
          Object.entries(refused)
            .filter(([field]) => field.startsWith("lines."))
            .map(([field, message]) => [
              `${field.slice("lines.".length)}:done`,
              message,
            ])
        )
      );
    } finally {
      setSaving(false);
    }
  };
  const columns: readonly GridColumn<Row>[] = [
    {
      key: "group_name",
      label: "İş grubu",
      width: "minmax(110px, 1fr)",
      render: (row) => row.group_name,
    },
    {
      key: "code",
      label: "Poz no",
      width: "minmax(100px, 0.8fr)",
      isRowHeader: true,
      render: (row) => row.code,
    },
    {
      key: "description",
      label: "Tanım",
      width: "minmax(140px, 2.4fr)",
      render: (row) => row.description,
    },
    {
      key: "contract",
      label: "Sözleşmede",
      width: "minmax(110px, 0.9fr)",
      align: "end",
      render: (row) =>
        isShared(contract, row)
          ? `%${qtyText(row.weight)}`
          : `${qtyText(row.contract_qty)} ${row.unit}`,
    },
    {
      key: "price",
      label: "Fiyat (TL)",
      width: "minmax(90px, 0.8fr)",
      align: "end",
      render: (row) =>
        isShared(contract, row) ? "" : priceText(row.unit_price),
    },
    {
      key: "done",
      label:
        contract.kind === "lump_sum" ? "Gerçekleşme (%)" : "Kümülatif miktar",
      width: "minmax(130px, 1fr)",
      align: "end",
      render: (row) => (row.done === 0 ? "" : qtyText(row.done)),
      edit: {
        text: (row) => (row.done === 0 ? "" : cellText(row.done)),
        parse: parseCell,
      },
    },
    {
      key: "amount",
      label: "Tutar",
      width: "minmax(146px, 1fr)",
      align: "end",
      render: (row) => moneyText(amountOf(row)),
      total: moneyText(total),
    },
  ];
  return (
    <Screen
      title="Önceki hakedişler"
      subtitle={`${contract.code} ${contract.name}`}
      layout="scroll"
      testId="contract-opening"
      actions={
        <>
          <Button type="button" variant={UIVariant.SECONDARY} onClick={back}>
            Sözleşmeye dön
          </Button>
          <WriteButton
            type="button"
            variant={UIVariant.PRIMARY}
            isLoading={isSaving}
            onClick={() => save()}
          >
            Kaydet
          </WriteButton>
        </>
      }
    >
      <LeaveQuestion isDirty={isDirty && !isSaving} />
      <Panel title="Son hakediş">{form.draw(fields)}</Panel>
      <TableCard
        title="Kalemlerin kümülatifi"
        toolbar={
          <WriteButton
            isWrite={false}
            type="button"
            variant={UIVariant.SECONDARY}
            size={UISize.SMALL}
            onClick={() => read()}
          >
            Dosyadan al
          </WriteButton>
        }
        footer={
          difference === null
            ? "Son hakedişin iş tutarını yazın; kalemlerin toplamıyla karşılaştırılır."
            : difference === 0
              ? "Kalemlerin toplamı hakedişin iş tutarını tutuyor."
              : `Kalemlerin toplamı hakedişin iş tutarından ${moneyText(Math.abs(difference))} ${difference > 0 ? "fazla" : "eksik"}.`
        }
      >
        <Sheet<Row>
          label="Kalemlerin kümülatifi"
          columns={columns}
          rows={rows}
          rowKey={({ id }) => id}
          errors={errors}
          onChange={(changes) => {
            setErrors({});
            setDone((kept) => ({
              ...kept,
              ...Object.fromEntries(
                changes.map(({ rowKey, value }) => [
                  rowKey,
                  typeof value === "number" ? value : 0,
                ])
              ),
            }));
          }}
          testId="opening-sheet"
        />
      </TableCard>
    </Screen>
  );
};

/** Önceki hakedişler: what was paid before the program, the next payment's earlier column. */
const OpeningPage = ({ id }: { readonly id: string }): ReactElement => {
  const { call } = useEngine();
  const load = useLoad(
    async () => ({
      contract: await call<Contract>("contract.contract:get", id),
      lines: await call<readonly ContractLine[]>("contract.sheet", {
        contract: id,
      }),
    }),
    [id]
  );
  return load.data === null ? (
    <Screen title="Önceki hakedişler" testId="contract-opening">
      <PatternState
        isLoading={load.isLoading}
        error={load.error}
        onRetry={load.reload}
      >
        {null}
      </PatternState>
    </Screen>
  ) : (
    <OpeningForm {...load.data} />
  );
};

export { OpeningPage };
