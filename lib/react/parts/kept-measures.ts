import { sayError, useEngine } from "@handijitcom/app-kit/program-react";
import { toast } from "@handijitcom/ui";
import { useRef, useState } from "react";

import { errorsOf, linesOf, newRow, rowsOf, unfinishedOf } from "./take-off";
import type { TakeOffLine, TakeOffRow } from "./take-off";

type KeptMeasures = {
  readonly rows: readonly TakeOffRow[];
  /** Changes the rows as they are by then and keeps them once every row says a quantity. */
  readonly change: (
    next: (rows: readonly TakeOffRow[]) => readonly TakeOffRow[]
  ) => void;
  /** What stands on the screen and nowhere else: a wrong or an unfinished row, a failed write. */
  readonly isUnkept: boolean;
  /** Waits for the write that is on its way. */
  readonly settle: () => Promise<void>;
  /** The rows are read again as they are kept. */
  readonly forget: () => void;
};

/** A take-off whose every change is kept at once, one write after another. */
const useKeptMeasures = ({
  owner,
  kept,
  isOpen,
  onKept,
}: {
  readonly owner: { readonly type: string; readonly id: string };
  readonly kept: readonly TakeOffLine[];
  readonly isOpen: boolean;
  readonly onKept?: () => void;
}): KeptMeasures => {
  const { call } = useEngine();
  const [typed, setTyped] = useState<readonly TakeOffRow[] | null>(null);
  /** The lines last kept, as text; null: those that were read. */
  const [written, setWritten] = useState<string | null>(null);
  const latest = useRef<readonly TakeOffRow[] | null>(null);
  const last = useRef<string | null>(null);
  const saving = useRef<Promise<void>>(Promise.resolve());
  const read = JSON.stringify(linesOf(rowsOf(kept)));
  const drawn = rowsOf(kept);
  const rows = typed ?? (drawn.length === 0 && isOpen ? [newRow([])] : drawn);
  const put = (next: readonly TakeOffRow[] | null): void => {
    latest.current = next;
    setTyped(next);
  };
  const isReady = (all: readonly TakeOffRow[]): boolean =>
    Object.keys(errorsOf(all)).length === 0 && !unfinishedOf(all);
  const keep = async (): Promise<void> => {
    const all = latest.current;
    // A later change waits for its turn with what the rows are by then.
    if (all === null || !isReady(all)) return;
    const lines = linesOf(all);
    const text = JSON.stringify(lines);
    if (text === (last.current ?? read)) return;
    try {
      await call("quantity.save", { owner, lines });
      last.current = text;
      setWritten(text);
      onKept?.();
    } catch (cause) {
      toast.error(sayError(cause));
    }
  };
  return {
    rows,
    change: (next) => {
      put(next(latest.current ?? rows));
      saving.current = saving.current.then(keep);
    },
    isUnkept:
      typed !== null && JSON.stringify(linesOf(typed)) !== (written ?? read),
    settle: () => saving.current,
    forget: () => {
      last.current = null;
      setWritten(null);
      put(null);
    },
  };
};

export { useKeptMeasures };
