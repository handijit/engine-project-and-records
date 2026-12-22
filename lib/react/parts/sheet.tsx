import { EditableGrid } from "@handijitcom/app-kit/react";
import type { EditableGridProps, GridColumn } from "@handijitcom/app-kit/react";
import { parseDecimalText, toDecimalText } from "@handijitcom/decimal";
import type { KeyboardEvent, ReactElement } from "react";

type CellParse = ReturnType<NonNullable<GridColumn<object>["edit"]>["parse"]>;

const SCALE = 4;

/** A `Qty4` as it is typed into a cell: "12,5". */
const cellText = (value: number | null): string =>
  value === null ? "" : toDecimalText(value, SCALE).replace(".", ",");

/** Reads "1.234,5" or "1234.5" back; an empty cell is none. */
const parseCell = (text: string): CellParse => {
  const typed = text.trim();
  if (typed === "") return { value: null };
  const parsed = parseDecimalText(
    typed.includes(",") ? typed.replaceAll(".", "").replace(",", ".") : typed,
    SCALE
  );
  return parsed === null || parsed.value < 0
    ? { error: "Sayı yazın, örneğin 12,50." }
    : { value: parsed.value };
};

/** A cell of a word that may be none. */
const parseText = (text: string): CellParse => ({ value: text.trim() });

/**
 * app-kit's grid with the key every quantity office knows: Ctrl+D writes the cell above into the
 * one the cursor is on. It is pasted, so the grid itself reads it, refuses it and says why.
 */
const Sheet = <Row,>(props: EditableGridProps<Row>): ReactElement => {
  const { columns, rows } = props;
  const copyAbove = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== "d")
      return;
    event.preventDefault();
    if (event.target instanceof HTMLInputElement) return;
    const cell = event.currentTarget.querySelector("[data-cell][data-active]");
    const [at = 0, column = 0] = (cell?.getAttribute("data-cell") ?? "")
      .split(":")
      .map(Number);
    const above = rows[at - 1];
    const text = above && columns[column]?.edit?.text(above);
    if (text === undefined) return;
    cell?.dispatchEvent(
      Object.assign(new Event("paste", { bubbles: true, cancelable: true }), {
        clipboardData: { getData: () => text },
      })
    );
  };
  return (
    <div role="presentation" onKeyDownCapture={copyAbove}>
      <EditableGrid<Row> {...props} />
    </div>
  );
};

export { cellText, parseCell, parseText, Sheet };
