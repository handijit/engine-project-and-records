import { formatDay, todayIso } from "@handijitcom/app-kit";
import {
  readAll,
  useEngine,
  useFormSave,
  useLoad,
} from "@handijitcom/app-kit/program-react";
import { WriteFormDialog } from "@handijitcom/app-kit/react";
import type { MeasurementState } from "@handijitcom/engine-project-and-records";
import {
  Combobox,
  DateField,
  Field,
  PercentInput,
  QuantityInput,
  Select,
} from "@handijitcom/ui";
import type { ReactElement } from "react";
import { useState } from "react";

import { qtyText } from "../kit";

type Measurement = {
  readonly id: string;
  readonly version: number;
  readonly code: string;
  readonly contract: string;
  readonly contract_name: string;
  readonly contract_code: string;
  readonly line: string;
  readonly line_code: string;
  readonly line_description: string;
  readonly group_name: string;
  readonly unit: string;
  readonly measured_on: string;
  readonly qty: number;
  readonly subcontract: string | null;
  /** The firm that did it, and the work it does. */
  readonly subcontract_name: string | null;
  readonly subcontract_work: string | null;
  readonly status: MeasurementState;
  readonly return_note: string | null;
  /** Whether the line is paid by its percent and not by its quantity. */
  readonly is_shared: boolean;
  readonly is_in_payment: boolean;
  /** What it comes to at the contract's price; null for a lump sum's. */
  readonly amount: number | null;
  /** The payment of the main contract it is in. */
  readonly payment_no: number | null;
  readonly measure_count: number;
};
/** What a contract's measurements are chosen from (`measurement.context`). */
type MeasurementContext = {
  readonly lines: readonly {
    readonly id: string;
    readonly code: string;
    readonly description: string;
    readonly group_name: string;
    readonly unit: string;
    readonly contract_qty: number;
    /** What the ledger has of it, approved. */
    readonly cum: number;
    readonly is_shared: boolean;
  }[];
  readonly subcontracts: readonly {
    readonly id: string;
    readonly name: string;
    readonly lines: readonly string[];
  }[];
};
type Choice = {
  readonly id: string;
  readonly code: string;
  readonly name: string;
};

const FIELDS = ["contract", "line", "measured_on", "qty", "subcontract"];

/** A measured amount with its unit: "73,11 m²", or a lump sum's "%62,5". */
const measuredText = (
  qty: number,
  { is_shared, unit }: { readonly is_shared: boolean; readonly unit: string }
): string => (is_shared ? `%${qtyText(qty)}` : `${qtyText(qty)} ${unit}`);

/** Ataşman gir: which work of which contract was measured and when; its measures come after. */
const MeasurementDialog = ({
  contract: given,
  row,
  onClose,
  onSaved,
}: {
  /** The contract the screen is of. */
  readonly contract?: string;
  /** The measurement to change; none: a new one. */
  readonly row?: Measurement;
  readonly onClose: () => void;
  readonly onSaved: (row: Measurement) => void;
}): ReactElement => {
  const { call } = useEngine();
  const save = useFormSave(FIELDS);
  const isFixed = given !== undefined || row !== undefined;
  const [chosen, setChosen] = useState<string | null>(
    row?.contract ?? given ?? null
  );
  const [line, setLine] = useState<string | null>(row?.line ?? null);
  const [measuredOn, setMeasuredOn] = useState(row?.measured_on ?? todayIso());
  const [qty, setQty] = useState<number | null>(
    row === undefined || row.qty === 0 ? null : row.qty
  );
  const [subcontract, setSubcontract] = useState(row?.subcontract ?? "");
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
  const context = useLoad(
    () =>
      contract === null
        ? Promise.resolve(null)
        : call<MeasurementContext>("measurement.context", { contract }),
    [contract]
  );
  // The last contract's lines stay with the load meanwhile: they are not the chosen one's.
  const lines = context.isLoading ? [] : (context.data?.lines ?? []);
  const work = lines.find(({ id }) => id === line);
  const takers = (context.data?.subcontracts ?? []).filter(
    (taker) => work?.is_shared === false && taker.lines.includes(work.id)
  );
  const isMeasured = (row?.measure_count ?? 0) > 0;
  const submit = async (): Promise<void> => {
    let saved: Measurement | undefined;
    const isDone = await save.run(async () => {
      saved = await call<Measurement>("measurement.measurement:save", {
        ...(row === undefined ? {} : { id: row.id, version: row.version }),
        contract,
        line,
        measured_on: measuredOn,
        qty: qty ?? 0,
        subcontract: takers.find(({ id }) => id === subcontract)?.id ?? null,
      });
    }, [
      ...(contract === null
        ? [{ field: "contract", message: "Sözleşmeyi seçin." }]
        : []),
      ...(work === undefined
        ? [{ field: "line", message: "Ölçülen kalemi seçin." }]
        : []),
      ...(measuredOn === ""
        ? [{ field: "measured_on", message: "Ölçü tarihini yazın." }]
        : []),
      ...(work?.is_shared === true && qty === null
        ? [{ field: "qty", message: "Gerçekleşme yüzdesini yazın." }]
        : []),
    ]);
    if (isDone && saved !== undefined) onSaved(saved);
  };
  return (
    <WriteFormDialog
      isOpen
      onClose={onClose}
      title={row === undefined ? "Ataşman gir" : `${row.code} bilgileri`}
      submitLabel={row === undefined ? "Devam et" : "Kaydet"}
      isSubmitting={save.isSaving}
      error={save.error}
      reads={[contracts, context]}
      onSubmit={submit}
      testId="measurement-dialog"
    >
      {!isFixed && (
        <Field label="Sözleşme" isRequired error={save.fieldError("contract")}>
          {(control) => (
            <Combobox
              {...control}
              label="Sözleşme"
              labels={{ placeholder: "Sözleşme seçin" }}
              value={contract}
              onChange={(next) => {
                setChosen(next);
                setLine(null);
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
      <Field
        label="Kalem"
        isRequired
        error={save.fieldError("line")}
        {...(work === undefined
          ? {}
          : {
              hint: work.is_shared
                ? `Onaylanan gerçekleşme %${qtyText(work.cum)}.`
                : `Sözleşmede ${measuredText(work.contract_qty, work)}, onaylanan ${measuredText(work.cum, work)}.`,
            })}
      >
        {(control) => (
          <Combobox
            {...control}
            label="Kalem"
            labels={{
              placeholder: "Poz no ya da tanımla arayın",
              emptyMessage: "Bu sözleşmede böyle bir kalem yok.",
            }}
            value={line}
            onChange={(next) => {
              // A percent typed is no quantity, nor a quantity a percent.
              if (
                lines.find(({ id }) => id === next)?.is_shared !==
                work?.is_shared
              )
                setQty(null);
              setLine(next);
            }}
            isLoading={context.isLoading}
            options={lines.map(({ code, description, group_name, id }) => ({
              value: id,
              label: `${code} ${description}`,
              description: group_name,
            }))}
          />
        )}
      </Field>
      <Field
        label="Ölçü tarihi"
        isRequired
        error={save.fieldError("measured_on")}
      >
        {(control) => (
          <DateField
            {...control}
            value={measuredOn}
            max={todayIso()}
            onChange={(event) => setMeasuredOn(event.target.value)}
          />
        )}
      </Field>
      {work?.is_shared === true && (
        <Field
          label="Bugüne kadar gerçekleşen (%)"
          isRequired
          hint="Bu ay yapılanı değil, işin başından beri yapılanı yazın."
          error={save.fieldError("qty")}
        >
          {(control) => (
            <PercentInput
              {...control}
              value={qty === null ? null : Math.round(qty / 100)}
              onChange={(next) => setQty(next === null ? null : next * 100)}
            />
          )}
        </Field>
      )}
      {work?.is_shared === false && !isMeasured && (
        <Field
          label="Miktar"
          hint="Ölçüleri satır satır yazacaksanız boş bırakın."
          error={save.fieldError("qty")}
        >
          {(control) => (
            <QuantityInput
              {...control}
              unitDigits={4}
              unit={work.unit}
              min={-Number.MAX_SAFE_INTEGER}
              value={qty}
              onChange={setQty}
            />
          )}
        </Field>
      )}
      {takers.length > 0 && (
        <Field
          label="İşi yapan"
          hint="Taşeronu seçerseniz bu ölçü onun hakedişine de girer."
          error={save.fieldError("subcontract")}
        >
          {(control) => (
            <Select
              {...control}
              label="İşi yapan"
              value={subcontract}
              onChange={setSubcontract}
              options={[
                { value: "", label: "Kendi ekibimiz" },
                ...takers.map(({ id, name }) => ({ value: id, label: name })),
              ]}
            />
          )}
        </Field>
      )}
    </WriteFormDialog>
  );
};

const dayText = (row: Pick<Measurement, "measured_on">): string =>
  formatDay(row.measured_on);

export type { Measurement, MeasurementContext };
export { dayText, measuredText, MeasurementDialog };
