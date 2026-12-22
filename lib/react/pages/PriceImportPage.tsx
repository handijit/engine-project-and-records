import { useEngine, useLoad } from "@handijitcom/app-kit/program-react";
import type { ImportOutcome } from "@handijitcom/app-kit/program-react";
import { Page, PatternState, useNavigation } from "@handijitcom/app-kit/react";
import {
  createRecordClient,
  ImportWizard,
  recordTerms,
} from "@handijitcom/app-kit/records";
import type { ImportSheet } from "@handijitcom/app-kit/records";
import { ITEM, omit } from "@handijitcom/engine-project-and-records";
import { toast } from "@handijitcom/ui";
import type { ReactElement } from "react";

import type { Route } from "../routes";

type Request = Parameters<
  ReturnType<typeof createRecordClient>["importPreview"]
>[0];

/** An item as an institution's file has it: the list is the one the page was opened for. */
const FILE_ITEM = {
  ...ITEM,
  fields: omit(ITEM.fields, "price_list"),
} as unknown as typeof ITEM;

/** The file with the list's name in a last cell of every row. */
const intoList = (request: Request, title: string): Request => {
  const width = Math.max(0, ...request.rows.map((row) => row.length));
  return {
    ...request,
    rows: request.rows.map((row) => [
      ...row,
      ...Array.from({ length: width - row.length }, () => null),
      title,
    ]),
    mapping: { ...request.mapping, price_list: width },
  };
};

/** "Listeyi içe al": a price list's items out of the institution's file, into that list. */
const PriceImportPage = ({
  list,
  onDone,
}: {
  readonly list: string;
  readonly onDone: () => void;
}): ReactElement => {
  const { call, client, terms } = useEngine();
  const navigation = useNavigation<Route>();
  const load = useLoad(
    () => call<{ readonly title: string }>("pricebook.price-list:get", list),
    [list]
  );
  if (load.data === null)
    return (
      <Page title="Listeyi içe al" layout="scroll" testId="price-import">
        <PatternState
          isLoading={load.error === null}
          error={load.error}
          onRetry={load.reload}
        >
          {null}
        </PatternState>
      </Page>
    );
  const { title } = load.data;
  const items = createRecordClient(ITEM, client.answer);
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
      .map(({ name, rows: [header = [], ...rows] }) => ({
        name,
        headers: header.map((cell) => (cell === null ? "" : String(cell))),
        rows,
      }));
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
    if (outcome !== "undone")
      navigation.replace({ view: "items", tab: "items", list });
  };
  return (
    <ImportWizard
      definition={FILE_ITEM}
      terms={recordTerms(FILE_ITEM, terms)}
      client={{
        importPreview: (request) =>
          items.importPreview(intoList(request, title)),
        importCommit: (request) => items.importCommit(intoList(request, title)),
        importUndo: items.importUndo,
      }}
      pickImport={pick}
      onDone={end}
      onCancel={() => navigation.replace({ view: "items", tab: "lists" })}
      intro={<p>{`Pozlar “${title}” listesine yazılır.`}</p>}
    />
  );
};

export { PriceImportPage };
