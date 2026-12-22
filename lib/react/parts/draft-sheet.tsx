import { sayError } from "@handijitcom/app-kit/program-react";
import type { GridColumn } from "@handijitcom/app-kit/react";
import {
  LeaveQuestion,
  TableCard,
  WriteButton,
} from "@handijitcom/app-kit/react";
import { toast, UISize, UIVariant } from "@handijitcom/ui";
import type { ReactElement, ReactNode } from "react";
import { useState } from "react";

import { refusedFields } from "../kit";
import { Sheet } from "./sheet";

type Keyed<Line> = Line & { readonly key: number };

const keyed = <Line,>(lines: readonly Line[]): readonly Keyed<Line>[] =>
  lines.map((line, key) => ({ ...line, key }));

/** A short table kept as a whole: written cell by cell, saved with one button. */
const DraftSheet = <Line extends object>({
  label,
  title,
  lines,
  columns,
  blank,
  addLabel,
  saveLabel,
  savedText,
  isReadOnly,
  onSave,
  empty,
  tools,
  footer,
  testId,
}: {
  readonly label: string;
  readonly title?: string;
  /** The table as it is kept. */
  readonly lines: readonly Line[];
  /** The columns, their totals over the rows on screen. */
  readonly columns: (
    rows: readonly Line[]
  ) => readonly GridColumn<Keyed<Line>>[];
  readonly blank: Line;
  readonly addLabel: string;
  readonly saveLabel: string;
  readonly savedText: string;
  readonly isReadOnly: boolean;
  /** Keeps the rows something is written in; the screen reads them again. */
  readonly onSave: (rows: readonly Line[]) => Promise<unknown>;
  readonly empty: { readonly title: string; readonly description: string };
  /** The ways to fill the table at once. */
  readonly tools?: (fill: (rows: readonly Line[]) => void) => ReactNode;
  readonly footer?: (rows: readonly Line[]) => ReactNode;
  readonly testId: string;
}): ReactElement => {
  const [typed, setTyped] = useState<readonly Keyed<Line>[] | null>(null);
  const [isSaving, setSaving] = useState(false);
  const [errors, setErrors] = useState<Readonly<Record<string, string>>>({});
  const rows = typed ?? keyed(lines);
  const change = (
    next: (all: readonly Keyed<Line>[]) => readonly Keyed<Line>[]
  ): void => {
    setErrors({});
    setTyped((all) => next(all ?? keyed(lines)));
  };
  const add = (): void =>
    change((all) => [
      ...all,
      { ...blank, key: Math.max(-1, ...all.map(({ key }) => key)) + 1 },
    ]);
  const fill = (next: readonly Line[]): void => change(() => keyed(next));
  const save = async (): Promise<void> => {
    const kept = rows.filter((row) =>
      Object.entries(blank).some(
        ([name, value]) => row[name as keyof Line] !== value
      )
    );
    setSaving(true);
    try {
      await onSave(
        kept.map(
          (row) =>
            Object.fromEntries(
              Object.keys(blank).map((name) => [name, row[name as keyof Line]])
            ) as Line
        )
      );
      setTyped(null);
      toast.success(savedText);
    } catch (cause) {
      toast.error(sayError(cause));
      // `rows.3.month` is the month of the fourth row sent.
      setErrors(
        Object.fromEntries(
          Object.entries(refusedFields(cause)).flatMap(([field, message]) => {
            const [, at, column] = field.split(".");
            const row = kept[Number(at)];
            return row === undefined || column === undefined
              ? []
              : [[`${String(row.key)}:${column}`, message]];
          })
        )
      );
    } finally {
      setSaving(false);
    }
  };
  const actions = !isReadOnly && (
    <span className="construction-row-actions">
      <WriteButton
        type="button"
        variant={UIVariant.SECONDARY}
        size={UISize.SMALL}
        onClick={add}
      >
        {addLabel}
      </WriteButton>
      {tools?.(fill)}
    </span>
  );
  return (
    <TableCard
      {...(title === undefined ? {} : { title })}
      {...(footer === undefined ? {} : { footer: footer(rows) })}
    >
      <LeaveQuestion isDirty={typed !== null && !isSaving} />
      <Sheet<Keyed<Line>>
        label={label}
        columns={columns(rows)}
        rows={rows}
        rowKey={({ key }) => String(key)}
        errors={errors}
        isReadOnly={isReadOnly}
        onChange={(changes) =>
          change((all) =>
            all.map((row) => ({
              ...row,
              ...Object.fromEntries(
                changes
                  .filter(({ rowKey }) => rowKey === String(row.key))
                  .map(({ columnKey, value }) => [columnKey, value])
              ),
            }))
          )
        }
        onAddRow={add}
        onRemoveRow={({ key }) =>
          change((all) => all.filter((row) => row.key !== key))
        }
        empty={{ ...empty, ...(isReadOnly ? {} : { action: actions }) }}
        testId={testId}
      />
      {!isReadOnly && (rows.length > 0 || typed !== null) && (
        <span className="construction-sheet-foot">
          {rows.length > 0 && actions}
          <WriteButton
            type="button"
            variant={UIVariant.PRIMARY}
            size={UISize.SMALL}
            disabled={typed === null}
            isLoading={isSaving}
            onClick={() => void save()}
          >
            {saveLabel}
          </WriteButton>
          <span className="construction-note">
            Ctrl+Backspace satırı siler.
          </span>
        </span>
      )}
    </TableCard>
  );
};

export { DraftSheet };
