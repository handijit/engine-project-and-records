import { useEngine, useLoad } from "@handijitcom/app-kit/program-react";
import type { GridChange, GridColumn } from "@handijitcom/app-kit/react";
import { TableCard, WriteButton } from "@handijitcom/app-kit/react";
import type { SheetLine } from "@handijitcom/engine-project-and-records";
import { Button, UISize, UIVariant } from "@handijitcom/ui";
import type { ReactElement } from "react";
import { useRef, useState } from "react";

import { LIST_LIMIT, moneyText, priceText, qtyText } from "../kit";
import type { Named, Page } from "../kit";
import { cellText, parseCell, Sheet } from "../parts/sheet";
import { RemoveButton } from "../parts/small-list";

/** A row of the sheet; one not kept yet has no id. */
type Row = Omit<SheetLine, "id"> & {
  readonly id: string | null;
  readonly key: string;
};

const lower = (text: string): string => text.trim().toLocaleLowerCase("tr");

/** The one group whose name begins as typed, else what was typed. */
const groupOf = (typed: string, groups: readonly string[]): string => {
  const found = groups.filter((name) => lower(name).startsWith(lower(typed)));
  return found.length === 1 ? (found[0] as string) : typed.trim();
};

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
  const [rows, setRows] = useState<readonly Row[]>(() =>
    lines.map((line) => ({ ...line, key: line.id }))
  );
  // The rows as last answered: a cell typed while the one before is being kept waits for its
  // version, and for the id of a new line.
  const latest = useRef(rows);
  const saving = useRef<Promise<void>>(Promise.resolve());
  const change = (next: (rows: readonly Row[]) => readonly Row[]): void => {
    latest.current = next(latest.current);
    setRows(latest.current);
  };
  const groups = useLoad(
    () => call<Page<Named>>("pricebook.work-group:list", { limit: LIST_LIMIT }),
    []
  );
  const names = [
    ...new Set([
      ...rows.map(({ group_name }) => group_name),
      ...(groups.data?.rows ?? []).map(({ name }) => name),
    ]),
  ].filter((name) => name !== "");
  const isWaiting = rows.some(({ id }) => id === null);
  const add = (): void => {
    if (isWaiting) return;
    change((all) => [
      ...all,
      {
        key: `new-${String(rows.length)}-${String(Date.now())}`,
        id: null,
        version: 0,
        group_name: all.at(-1)?.group_name ?? "",
        item: "",
        code: "",
        description: "",
        unit: "",
        qty: 0,
        unit_price: 0,
        amount: 0,
        measure_count: 0,
      },
    ]);
  };
  const put = (key: string, patch: Partial<Row>): void =>
    change((all) =>
      all.map((row) => (row.key === key ? { ...row, ...patch } : row))
    );
  const keep = async (key: string, typed: Partial<Row>): Promise<void> => {
    const row = latest.current.find((each) => each.key === key);
    if (row === undefined) return;
    const patch = {
      ...typed,
      ...("qty" in typed ? { qty: typed.qty ?? 0 } : {}),
    };
    if (row.id === null) {
      put(key, patch);
      const { group_name, code, qty } = { ...row, ...patch };
      // A new line is kept once it has its group and its item.
      if (group_name === "" || code === "") return;
      put(
        key,
        await call<SheetLine>("estimate.line:save", {
          estimate,
          group_name,
          code,
          qty,
        })
      );
    } else
      put(
        key,
        await call<SheetLine>("estimate.line:save", {
          id: row.id,
          version: row.version,
          ...patch,
        })
      );
    onChanged();
  };
  const save = (changes: readonly GridChange<Row>[]): Promise<void> => {
    const patches = new Map<string, Partial<Row>>();
    for (const { columnKey, rowKey, value } of changes)
      patches.set(rowKey, { ...patches.get(rowKey), [columnKey]: value });
    const done = saving.current.then(async () => {
      for (const [key, typed] of patches) await keep(key, typed);
    });
    // The next cell is kept whatever became of this one.
    saving.current = done.catch(() => undefined);
    return done;
  };
  const columns: readonly GridColumn<Row>[] = [
    {
      key: "group_name",
      label: "İş grubu",
      width: "minmax(120px, 1.2fr)",
      render: (row) => row.group_name,
      edit: {
        text: (row) => row.group_name,
        parse: (text) =>
          text.trim() === ""
            ? { error: "İş grubunu yazın." }
            : { value: groupOf(text, names) },
      },
    },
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
        onRemoveRow={(row) => {
          if (row.id === null)
            change((all) => all.filter(({ key }) => key !== row.key));
        }}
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
