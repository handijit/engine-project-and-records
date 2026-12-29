import type { GridChange } from "@handijitcom/app-kit/react";
import { useLayoutEffect, useRef, useState } from "react";

/** A row of a sheet kept cell by cell; one not kept yet has no id. */
type Kept = { readonly id: string; readonly version: number };
type SheetRow<Line extends Kept> = Omit<Line, "id"> & {
  readonly id: string | null;
  readonly key: string;
};

type SheetRows<Line extends Kept> = {
  readonly rows: readonly SheetRow<Line>[];
  /** What a new row that something is written in lacks: "birimini"; null once it is kept. */
  readonly lacks: string | null;
  /** The cells to fill before another row is added, once one was asked for. */
  readonly errors: Readonly<Record<string, string>>;
  readonly add: () => void;
  /** Takes away a row that was never kept. */
  readonly drop: (row: SheetRow<Line>) => void;
  readonly save: (
    changes: readonly GridChange<SheetRow<Line>>[]
  ) => Promise<void>;
};

/**
 * The sheet's rows after its record is read again: a row changed elsewhere (its take-off in another
 * tab, a file taken in) is shown as it is now, one kept here since that reading stays as it was
 * answered, and a row not kept yet stays with what is written in it.
 */
const readAgain = <Line extends Kept>(
  rows: readonly SheetRow<Line>[],
  lines: readonly Line[],
  isNew: (id: string) => boolean
): readonly SheetRow<Line>[] => {
  const held = new Map(rows.map((row) => [row.id, row]));
  const read = new Set(lines.map(({ id }) => id));
  return [
    ...lines.map((line) => {
      const row = held.get(line.id);
      return row !== undefined && row.version > line.version
        ? row
        : { ...line, key: row?.key ?? line.id };
    }),
    ...rows.filter(({ id }) => id === null || (isNew(id) && !read.has(id))),
  ];
};

/** The rows of a sheet whose every change is kept at once. */
const useSheetRows = <Line extends Kept>({
  lines,
  blank,
  keep,
  onKept,
  missing,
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
  /** The cells a new row cannot be kept without, each with how it is named: "birimi". */
  readonly missing: (
    row: SheetRow<Line>
  ) => readonly { readonly column: string; readonly name: string }[];
}): SheetRows<Line> => {
  const [rows, setRows] = useState<readonly SheetRow<Line>[]>(() =>
    lines.map((line) => ({ ...line, key: line.id }))
  );
  // The rows as last answered: a cell typed while the one before is being kept waits for its
  // version, and for the id of a new row.
  const latest = useRef(rows);
  /** The new rows something was written in. */
  const [typed, setTyped] = useState<ReadonlySet<string>>(new Set());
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
  /** The rows kept here that no reading has shown yet. */
  const added = useRef(new Set<string>());
  useLayoutEffect(() => {
    latest.current = readAgain(latest.current, lines, (id) =>
      added.current.has(id)
    );
    for (const { id } of lines) added.current.delete(id);
    setRows(latest.current);
  }, [lines]);
  const [isAsked, setAsked] = useState(false);
  const waiting = rows.find(({ id }) => id === null);
  const wanted = waiting === undefined ? [] : missing(waiting);
  const isTyped = waiting !== undefined && typed.has(waiting.key);
  return {
    rows,
    lacks: !isTyped
      ? null
      : wanted.length === 0
        ? "eksiğini"
        : wanted.map(({ name }) => name).join(" ve "),
    errors:
      isAsked && waiting !== undefined
        ? Object.fromEntries(
            wanted.map(({ column, name }) => [
              `${waiting.key}:${column}`,
              `Önce bu satırın ${name} yazın.`,
            ])
          )
        : {},
    add: () => {
      if (waiting !== undefined) {
        setAsked(true);
        return;
      }
      setAsked(false);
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
          if (row.id === null) {
            put(key, patch);
            setTyped((all) => new Set([...all, key]));
          }
          const kept = keep(row, patch);
          if (kept === null) continue;
          const answer = await kept;
          if (row.id === null && answer.id !== undefined)
            added.current.add(answer.id);
          put(key, answer as Partial<SheetRow<Line>>);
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
