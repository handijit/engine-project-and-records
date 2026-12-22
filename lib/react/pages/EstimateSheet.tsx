import { useEngine } from "@handijitcom/app-kit/program-react";
import type { GridColumn } from "@handijitcom/app-kit/react";
import { TableCard, WriteButton } from "@handijitcom/app-kit/react";
import type { SheetLine } from "@handijitcom/engine-project-and-records";
import { Button, UISize, UIVariant } from "@handijitcom/ui";
import type { ReactElement } from "react";

import { moneyText, priceText, qtyText } from "../kit";
import { groupColumn, useGroupNames } from "../parts/groups";
import { cellText, parseCell, Sheet } from "../parts/sheet";
import { useSheetRows } from "../parts/sheet-rows";
import type { SheetRow } from "../parts/sheet-rows";
import { RemoveButton } from "../parts/small-list";

type Row = SheetRow<SheetLine>;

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
  const { add, drop, isWaiting, rows, save } = useSheetRows<SheetLine>({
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
    }),
    keep: ({ id, version, ...row }, typed) => {
      const patch = {
        ...typed,
        ...("qty" in typed ? { qty: typed.qty ?? 0 } : {}),
      };
      const { code, group_name, qty } = { ...row, ...patch };
      if (id !== null)
        return call<SheetLine>("estimate.line:save", { id, version, ...patch });
      // A new line is kept once it has its group and its item.
      return group_name === "" || code === ""
        ? null
        : call<SheetLine>("estimate.line:save", {
            estimate,
            group_name,
            code,
            qty,
          });
    },
    onKept: onChanged,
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
    },
    {
      key: "unit",
      label: "Birim",
      width: "50px",
      render: (row) => row.unit,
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
      render: (row) => (row.id === null ? "" : priceText(row.unit_price)),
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
      <Sheet<Row>
        label="Keşif pozları"
        columns={columns}
        rows={rows}
        rowKey={({ key }) => key}
        isReadOnly={isReadOnly}
        onChange={save}
        onAddRow={add}
        onRemoveRow={drop}
        empty={{
          title: "Bu keşifte henüz poz yok.",
          description:
            "Poz numarasını ızgaraya yazın, listeden arayın ya da dosyadan alın.",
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
            disabled={isWaiting}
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
            Enter alt satıra, Tab sağa geçer; Ctrl+D üstteki hücreyi kopyalar.
            Değişiklikler hemen kaydedilir.
          </span>
        </span>
      )}
    </TableCard>
  );
};

export { EstimateSheet };
