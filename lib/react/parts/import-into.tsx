import { useEngine, useLoad } from "@handijitcom/app-kit/program-react";
import type { ImportOutcome } from "@handijitcom/app-kit/program-react";
import { Page, PatternState } from "@handijitcom/app-kit/react";
import {
  createRecordClient,
  ImportWizard,
  recordTerms,
} from "@handijitcom/app-kit/records";
import type { ImportSheet } from "@handijitcom/app-kit/records";
import type { RecordDefinition } from "@handijitcom/engine-kit";
import { omit } from "@handijitcom/engine-project-and-records";
import { toast } from "@handijitcom/ui";
import type { ReactElement } from "react";

type Request = Parameters<
  ReturnType<typeof createRecordClient>["importPreview"]
>[0];

/** The file with the owner's name in a last cell of every row. */
const intoOwner = (request: Request, field: string, name: string): Request => {
  const width = Math.max(0, ...request.rows.map((row) => row.length));
  return {
    ...request,
    rows: request.rows.map((row) => [
      ...row,
      ...Array.from({ length: width - row.length }, () => null),
      name,
    ]),
    mapping: { ...request.mapping, [field]: width },
  };
};

/**
 * A spreadsheet's rows into the record the page was opened for (a price list's items, an
 * estimate's lines): the file is not asked for that record.
 */
const ImportInto = ({
  title,
  record,
  owner: { channel, id, field, display },
  omitted = [],
  introOf,
  onDone,
  onWritten,
  onCancel,
  testId,
}: {
  readonly title: string;
  /** What a row becomes. */
  readonly record: RecordDefinition;
  readonly owner: {
    /** The owner's record and its id, its field in the row, and what the field finds it by. */
    readonly channel: string;
    readonly id: string;
    readonly field: string;
    readonly display: string;
  };
  /** The other fields a file is not asked for. */
  readonly omitted?: readonly string[];
  readonly introOf: (name: string) => string;
  /** The rows were written or taken back: every screen reads again. */
  readonly onDone: () => void;
  readonly onWritten: () => void;
  readonly onCancel: () => void;
  readonly testId: string;
}): ReactElement => {
  const { call, client, terms } = useEngine();
  const load = useLoad(
    () => call<Readonly<Record<string, unknown>>>(`${channel}:get`, id),
    [channel, id]
  );
  if (load.data === null)
    return (
      <Page title={title} layout="scroll" testId={testId}>
        <PatternState
          isLoading={load.error === null}
          error={load.error}
          onRetry={load.reload}
        >
          {null}
        </PatternState>
      </Page>
    );
  const name = String(load.data[display]);
  const file: RecordDefinition = {
    ...record,
    fields: omit(record.fields, field, ...omitted),
  };
  const rows = createRecordClient(record, client.answer);
  const pick = async (): Promise<ImportSheet | null> => {
    const { fileName, sheets, error } = await client.transfer.readSheet({
      withTime: true,
    });
    if (error !== null) throw new Error(error);
    if (fileName === null) {
      toast.info("Dosya seçilmedi.");
      return null;
    }
    const filled = sheets
      .filter((sheet) => sheet.rows.length > 0)
      .map((sheet) => {
        const [header = [], ...body] = sheet.rows;
        return {
          name: sheet.name,
          headers: header.map((cell) => (cell === null ? "" : String(cell))),
          rows: body,
        };
      });
    const [first] = filled;
    if (first === undefined)
      throw new Error(
        "Bu dosyada satır yok. Başlıkları ve pozları olan bir dosya seçin."
      );
    return {
      fileName,
      headers: first.headers,
      rows: first.rows,
      ...(filled.length < 2 ? {} : { sheets: filled }),
    };
  };
  const end = (outcome: ImportOutcome): void => {
    onDone();
    if (outcome !== "undone") onWritten();
  };
  return (
    <ImportWizard
      definition={file}
      terms={recordTerms(file, terms)}
      client={{
        importPreview: (request) =>
          rows.importPreview(intoOwner(request, field, name)),
        importCommit: (request) =>
          rows.importCommit(intoOwner(request, field, name)),
        importUndo: rows.importUndo,
      }}
      pickImport={pick}
      onDone={end}
      onCancel={onCancel}
      intro={<p>{introOf(name)}</p>}
    />
  );
};

export { ImportInto };
