import { useEngine } from "@handijitcom/app-kit/program-react";
import type { GridColumn } from "@handijitcom/app-kit/react";
import {
  LeaveQuestion,
  TableCard,
  WriteButton,
} from "@handijitcom/app-kit/react";
import type { SheetLine } from "@handijitcom/engine-project-and-records";
import { Button, UISize, UIVariant } from "@handijitcom/ui";
import type { ReactElement } from "react";

import { moneyText, priceText, qtyText } from "../kit";
import { groupColumn, useGroupNames } from "../parts/groups";
import { cellText, parseCell, parsePriceCell, Sheet } from "../parts/sheet";
import { useSheetRows } from "../parts/sheet-rows";
import type { SheetRow } from "../parts/sheet-rows";
import { RemoveButton } from "../parts/small-list";

type Row = SheetRow<SheetLine>;

// A number may be a list's, which says the rest; without one the row is the firm's own work.
const missing = ({
  code,
  description,
  unit,
}: Pick<Row, "code" | "description" | "unit">) =>
  code !== ""
    ? []
    : [
        ...(description === ""
          ? [{ column: "description", name: "poz numarasını ya da tanımını" }]
          : []),
        ...(unit === "" ? [{ column: "unit", name: "birimini" }] : []),
      ];
const wordCell = (
  key: "description" | "unit",
  wanted: string
): NonNullable<GridColumn<Row>["edit"]> => ({
  text: (row) => row[key],
  parse: (text) =>
    text.trim() === "" ? { error: wanted } : { value: text.trim() },
  isDisabled: isListed,
});
/** The words and the price of a list's work are the list's; a new row's and an own work's are typed. */
const isListed = ({ id, is_own }: Row): boolean => id !== null && !is_own;

/** An estimate's works as a spreadsheet; a change is kept at once. */
const EstimateSheet = ({
  estimate,
  lines,
  isReadOnly,
  onMeasure,
  onPick,
  onChanged,
  onReplaced,
}: {
  readonly estimate: string;
  readonly lines: readonly SheetLine[];
  readonly isReadOnly: boolean;
  /** Opens a line's take-off. */
  readonly onMeasure: (line: string) => void;
  /** Opens the search of an item to add. */
  readonly onPick: () => void;
  /** A row was kept: the totals beside the sheet are read again. */
  readonly onChanged: () => void;
  /** Rows went or came back: the sheet itself is read again. */
  readonly onReplaced: () => void;
}): ReactElement => {
  const { call } = useEngine();
  const { add, drop, errors, lacks, rows, save } = useSheetRows<SheetLine>({
    lines,
    blank: (last) => ({
      version: 0,
      group_name: last?.group_name ?? "",
      item: "",
      code: "",
      description: "",
      unit: "",
      qty: 0,
      unit_price: 0,
      amount: 0,
      measure_count: 0,
      is_own: true,
    }),
    keep: ({ id, version, ...row }, typed) => {
      const patch = {
        ...typed,
        ...("qty" in typed ? { qty: typed.qty ?? 0 } : {}),
        ...("unit_price" in typed ? { unit_price: typed.unit_price ?? 0 } : {}),
      };
      const next = { ...row, ...patch };
      if (id !== null)
        return call<SheetLine>("estimate.line:save", { id, version, ...patch });
      const word = (text: string): string | null => (text === "" ? null : text);
      return missing(next).length > 0
        ? null
        : call<SheetLine>("estimate.line:save", {
            estimate,
            group_name: word(next.group_name),
            code: word(next.code),
            description: word(next.description),
            unit: word(next.unit),
            qty: next.qty,
            unit_price: next.unit_price,
          });
    },
    onKept: onChanged,
    missing,
  });
  const groups = useGroupNames(rows);
  const columns: readonly GridColumn<Row>[] = [
    groupColumn<Row>(groups),
    {
      key: "code",
      label: "Poz no",
      width: "minmax(100px, 0.8fr)",
      render: (row) => row.code,
      edit: {
        text: (row) => row.code,
        parse: (text) =>
          text.trim() === ""
            ? { error: "Poz no yazın." }
            : { value: text.trim() },
      },
    },
    {
      key: "description",
      label: "Tanım",
      width: "minmax(140px, 2.4fr)",
      render: (row) => row.description,
      edit: wordCell("description", "Tanımı yazın."),
    },
    {
      key: "unit",
      label: "Birim",
      width: "minmax(80px, 0.6fr)",
      render: (row) => row.unit,
      edit: wordCell("unit", "Birimi yazın."),
    },
    {
      key: "qty",
      label: "Miktar",
      width: "minmax(88px, 0.8fr)",
      align: "end",
      render: (row) => (row.qty === 0 ? "" : qtyText(row.qty)),
      edit: {
        text: (row) => (row.qty === 0 ? "" : cellText(row.qty)),
        parse: parseCell,
        // A measured quantity is changed in its take-off.
        isDisabled: (row) => row.measure_count > 0,
      },
    },
    {
      key: "unit_price",
      label: "Birim fiyat (TL)",
      width: "minmax(100px, 0.8fr)",
      align: "end",
      render: (row) => (row.unit_price === 0 ? "" : priceText(row.unit_price)),
      edit: {
        text: (row) => (row.unit_price === 0 ? "" : cellText(row.unit_price)),
        parse: parsePriceCell,
        isDisabled: isListed,
      },
    },
    {
      key: "amount",
      label: "Tutar",
      width: "minmax(146px, 1fr)",
      align: "end",
      render: (row) => (row.id === null ? "" : moneyText(row.amount)),
      total: moneyText(rows.reduce((sum, { amount }) => sum + amount, 0)),
    },
    {
      key: "actions",
      label: "Metraj",
      width: "190px",
      render: ({ id, code, measure_count, version }) =>
        id === null ? null : (
          <span className="construction-row-actions">
            <Button
              type="button"
              variant={UIVariant.SECONDARY}
              size={UISize.XSMALL}
              tabIndex={-1}
              onClick={() => onMeasure(id)}
            >
              {measure_count === 0
                ? "Metraj"
                : `Metraj (${String(measure_count)})`}
            </Button>
            {!isReadOnly && (
              <RemoveButton
                channel="estimate.line"
                row={{ id, version }}
                name={code}
                onRemoved={onReplaced}
              />
            )}
          </span>
        ),
    },
  ];
  return (
    <TableCard>
      <LeaveQuestion isDirty={lacks !== null} />
      <Sheet<Row>
        label="Keşif pozları"
        columns={columns}
        rows={rows}
        rowKey={({ key }) => key}
        errors={errors}
        isReadOnly={isReadOnly}
        onChange={save}
        onAddRow={add}
        onRemoveRow={drop}
        empty={{
          title: "Bu keşifte henüz poz yok.",
          description:
            "Poz numarasını yazın, listeden arayın ya da listede olmayan işi tanımıyla kendiniz yazın.",
          ...(isReadOnly
            ? {}
            : {
                action: (
                  <WriteButton
                    type="button"
                    variant={UIVariant.PRIMARY}
                    onClick={add}
                  >
                    İlk pozu yaz
                  </WriteButton>
                ),
              }),
        }}
        testId="estimate-sheet"
      />
      {!isReadOnly && (
        <span className="construction-sheet-foot">
          <WriteButton
            type="button"
            variant={UIVariant.SECONDARY}
            size={UISize.SMALL}
            onClick={add}
          >
            Satır ekle
          </WriteButton>
          <WriteButton
            type="button"
            variant={UIVariant.SECONDARY}
            size={UISize.SMALL}
            onClick={onPick}
          >
            Listeden poz ekle
          </WriteButton>
          <span className="construction-note">
            {lacks === null
              ? "Listede olmayan işin tanımını, birimini ve fiyatını siz yazın. Değişiklikler hemen kaydedilir."
              : `Yeni satır daha kaydedilmedi; ${lacks} yazınca kaydedilir.`}
          </span>
        </span>
      )}
    </TableCard>
  );
};

export { EstimateSheet };
