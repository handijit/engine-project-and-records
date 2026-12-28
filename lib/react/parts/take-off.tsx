import type { GridColumn } from "@handijitcom/app-kit/react";
import { WriteButton } from "@handijitcom/app-kit/react";
import {
  measuredQty,
  omit,
  totalQty,
} from "@handijitcom/engine-project-and-records";
import type { Measure } from "@handijitcom/engine-project-and-records";
import { TableCheckbox, UISize, UIVariant } from "@handijitcom/ui";
import type { ReactElement } from "react";

import { qtyText } from "../kit";
import { cellText, parseCell, parseText, Sheet } from "./sheet";

type TakeOffLine = Measure & {
  readonly description: string;
  readonly sheet: string;
  readonly floor: string;
  readonly axis: string;
};
/** A line on screen, with a key that stays while it is worked on. */
type TakeOffRow = TakeOffLine & { readonly key: number };

const EMPTY: TakeOffLine = {
  description: "",
  sheet: "",
  floor: "",
  axis: "",
  count: null,
  length: null,
  width: null,
  height: null,
  formula: "",
  is_deduction: false,
};
const PLACES = [
  ["description", "Açıklama", "minmax(140px, 2fr)"],
  ["sheet", "Pafta", "minmax(60px, 0.6fr)"],
  ["floor", "Kat", "minmax(60px, 0.8fr)"],
  ["axis", "Aks", "minmax(60px, 0.8fr)"],
] as const;
const MEASURES = [
  ["count", "Adet"],
  ["length", "Boy"],
  ["width", "En"],
  ["height", "Yükseklik"],
] as const;

const rowsOf = (lines: readonly TakeOffLine[]): readonly TakeOffRow[] =>
  lines.map((line, key) => ({ ...line, key }));
const newRow = (rows: readonly TakeOffRow[]): TakeOffRow => ({
  ...EMPTY,
  key: Math.max(-1, ...rows.map(({ key }) => key)) + 1,
});
/** The count says how many times: none of it is no measure. */
const parseCount = (text: string): ReturnType<typeof parseCell> => {
  const read = parseCell(text);
  return "value" in read && read.value === 0
    ? { error: "Adet 0 olmaz; saymayacaksanız boş bırakın ya da satırı silin." }
    : read;
};
/** What a line comes to, written straight: as many of one, in place of its measures. */
const straight = (qty: number | null): Partial<TakeOffLine> => ({
  count: qty,
  length: null,
  width: null,
  height: null,
  formula: "",
});
const isBlank = (row: TakeOffRow): boolean =>
  Object.entries(EMPTY).every(
    ([name, empty]) => row[name as keyof TakeOffLine] === empty
  );
/** The lines as they are kept: a row nothing was written in is none. */
const linesOf = (rows: readonly TakeOffRow[]): readonly TakeOffLine[] =>
  rows.filter((row) => !isBlank(row)).map((row) => omit(row, "key"));

const qtyOf = (row: TakeOffRow): number => {
  const result = measuredQty(row);
  return "qty" in result ? result.qty : 0;
};
/** Whether a row says something and no quantity yet: kept so, it would count as nothing. */
const unfinishedOf = (rows: readonly TakeOffRow[]): boolean =>
  rows.some((row) => !isBlank(row) && qtyOf(row) === 0);
/** What each line is wrong about, by its cell. */
const errorsOf = (
  rows: readonly TakeOffRow[]
): Readonly<Record<string, string>> =>
  Object.fromEntries(
    rows.flatMap((row) => {
      const result = measuredQty(row);
      return "error" in result
        ? [
            [
              `${String(row.key)}:${row.formula === "" ? "count" : "formula"}`,
              result.error,
            ],
          ]
        : [];
    })
  );
/** What the rows come to, those that are wrong counted as nothing. */
const totalOf = (rows: readonly TakeOffRow[]): number =>
  totalQty(
    rows.map((row) => ({ qty: qtyOf(row), is_deduction: row.is_deduction }))
  );

/** The lines of a take-off as a spreadsheet: measures, formulas and deductions, added up. */
const TakeOffSheet = ({
  rows,
  onChange,
  unit,
  isReadOnly = false,
}: {
  readonly rows: readonly TakeOffRow[];
  /** Changes the rows as they are by then: the grid answers a moment after the key. */
  readonly onChange: (
    change: (rows: readonly TakeOffRow[]) => readonly TakeOffRow[]
  ) => void;
  readonly unit: string;
  readonly isReadOnly?: boolean;
}): ReactElement => {
  const add = (): void => onChange((all) => [...all, newRow(all)]);
  const set = (key: number, patch: Partial<TakeOffLine>): void =>
    onChange((all) =>
      all.map((row) => (row.key === key ? { ...row, ...patch } : row))
    );
  const columns: readonly GridColumn<TakeOffRow>[] = [
    ...PLACES.map(([key, label, width]) => ({
      key,
      label,
      width,
      render: (row: TakeOffRow) => row[key],
      edit: { text: (row: TakeOffRow) => row[key], parse: parseText },
    })),
    ...MEASURES.map(([key, label]) => ({
      key,
      label,
      width: "minmax(72px, 0.7fr)",
      align: "end" as const,
      render: (row: TakeOffRow) => qtyText(row[key]),
      edit: {
        text: (row: TakeOffRow) => cellText(row[key]),
        parse: key === "count" ? parseCount : parseCell,
      },
    })),
    {
      key: "formula",
      label: "Formül",
      width: "minmax(110px, 1.4fr)",
      render: (row) => row.formula,
      edit: { text: (row) => row.formula, parse: parseText },
    },
    {
      key: "is_deduction",
      label: "Düşüm",
      width: "68px",
      align: "center",
      render: (row) => (
        <TableCheckbox
          label="Düşüm"
          checked={row.is_deduction}
          disabled={isReadOnly}
          onChange={(event) =>
            set(row.key, { is_deduction: event.target.checked })
          }
        />
      ),
      // From the keyboard: any letter ticks it, Delete clears it.
      edit: {
        text: (row) => (row.is_deduction ? "x" : ""),
        parse: (text) => ({ value: text.trim() !== "" }),
      },
    },
    {
      key: "qty",
      label: `Miktar (${unit})`,
      width: "minmax(104px, 1fr)",
      align: "end",
      render: (row) =>
        isBlank(row)
          ? ""
          : `${row.is_deduction ? "−" : ""}${qtyText(qtyOf(row))}`,
      edit: {
        text: (row) => (isBlank(row) ? "" : cellText(qtyOf(row))),
        parse: parseCount,
      },
      total: qtyText(totalOf(rows)),
    },
  ];
  return (
    <>
      <Sheet<TakeOffRow>
        label="Metraj"
        columns={columns}
        rows={rows}
        rowKey={({ key }) => String(key)}
        errors={errorsOf(rows)}
        isReadOnly={isReadOnly}
        onChange={(changes) => {
          const patches = new Map<number, Partial<TakeOffLine>>();
          for (const { columnKey, row, value } of changes)
            patches.set(row.key, {
              ...patches.get(row.key),
              ...(columnKey === "qty"
                ? straight(value as number | null)
                : { [columnKey]: value }),
            });
          onChange((all) =>
            all.map((row) => ({ ...row, ...patches.get(row.key) }))
          );
        }}
        onAddRow={add}
        onRemoveRow={({ key }) =>
          onChange((all) => all.filter((row) => row.key !== key))
        }
        empty={{
          title: "Henüz ölçü yok.",
          description:
            "Ölçüleri satır satır yazın; miktar kendiliğinden toplanır.",
          action: (
            <WriteButton
              type="button"
              variant={UIVariant.PRIMARY}
              onClick={add}
            >
              Ölçü satırı ekle
            </WriteButton>
          ),
        }}
        testId="take-off-sheet"
      />
      {!isReadOnly && rows.length > 0 && (
        <span className="construction-sheet-foot">
          <WriteButton
            type="button"
            variant={UIVariant.SECONDARY}
            size={UISize.SMALL}
            onClick={add}
          >
            Ölçü satırı ekle
          </WriteButton>
          <span className="construction-note">
            Enter alt satıra, Tab sağa geçer; Ctrl+D üstteki hücreyi kopyalar,
            Ctrl+Backspace satırı siler. Ölçü yoksa miktarı doğrudan yazın;
            formülde ADET, BOY, EN, YÜKSEKLİK yazabilirsiniz.
          </span>
        </span>
      )}
    </>
  );
};

export type { TakeOffLine, TakeOffRow };
export {
  errorsOf,
  linesOf,
  newRow,
  rowsOf,
  TakeOffSheet,
  totalOf,
  unfinishedOf,
};
