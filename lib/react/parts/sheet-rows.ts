import type { GridChange } from "@handijitcom/app-kit/react";
import { useRef, useState } from "react";

/** A row of a sheet kept cell by cell; one not kept yet has no id. */
type SheetRow<Line extends { readonly id: string }> = Omit<Line, "id"> & {
  readonly id: string | null;
  readonly key: string;
};

type SheetRows<Line extends { readonly id: string }> = {
  readonly rows: readonly SheetRow<Line>[];
  /** A new row is not kept yet; another one waits for it. */
  readonly isWaiting: boolean;
  readonly add: () => void;
  /** Takes away a row that was never kept. */
  readonly drop: (row: SheetRow<Line>) => void;
  readonly save: (
    changes: readonly GridChange<SheetRow<Line>>[]
  ) => Promise<void>;
};

/** The rows of a sheet whose every change is kept at once. */
const useSheetRows = <Line extends { readonly id: string }>({
  lines,
  blank,
  keep,
  onKept,
}: {
  readonly lines: readonly Line[];
  /** A new row, after the last one. */
  readonly blank: (last: SheetRow<Line> | undefined) => Omit<Line, "id">;
  /** Keeps a changed row and answers what of it is new; null while it lacks what it needs. */
  readonly keep: (
    row: SheetRow<Line>,
    patch: Partial<SheetRow<Line>>
  ) => Promise<Partial<Line>> | null;
  /** A row was kept: the totals beside the sheet are read again. */
  readonly onKept: () => void;
}): SheetRows<Line> => {
  const [rows, setRows] = useState<readonly SheetRow<Line>[]>(() =>
    lines.map((line) => ({ ...line, key: line.id }))
  );
  // The rows as last answered: a cell typed while the one before is being kept waits for its
  // version, and for the id of a new row.
  const latest = useRef(rows);
  const saving = useRef<Promise<void>>(Promise.resolve());
  const change = (
    next: (all: readonly SheetRow<Line>[]) => readonly SheetRow<Line>[]
  ): void => {
    latest.current = next(latest.current);
    setRows(latest.current);
  };
  const put = (key: string, patch: Partial<SheetRow<Line>>): void =>
    change((all) =>
      all.map((row) => (row.key === key ? { ...row, ...patch } : row))
    );
  const isWaiting = rows.some(({ id }) => id === null);
  return {
    rows,
    isWaiting,
    add: () => {
      if (isWaiting) return;
      change((all) => [
        ...all,
        {
          ...blank(all.at(-1)),
          key: `new-${String(all.length)}-${String(Date.now())}`,
          id: null,
        },
      ]);
    },
    drop: ({ id, key }) => {
      if (id === null) change((all) => all.filter((row) => row.key !== key));
    },
    save: (changes) => {
      const patches = new Map<string, Partial<SheetRow<Line>>>();
      for (const { columnKey, rowKey, value } of changes)
        patches.set(rowKey, {
          ...patches.get(rowKey),
          [columnKey]: value,
        } as Partial<SheetRow<Line>>);
      const done = saving.current.then(async () => {
        for (const [key, patch] of patches) {
          const row = latest.current.find((each) => each.key === key);
          if (row === undefined) continue;
          if (row.id === null) put(key, patch);
          const kept = keep(row, patch);
          if (kept === null) continue;
          put(key, (await kept) as Partial<SheetRow<Line>>);
          onKept();
        }
      });
      // The next cell is kept whatever became of this one.
      saving.current = done.catch(() => undefined);
      return done;
    },
  };
};

export type { SheetRow };
export { useSheetRows };
