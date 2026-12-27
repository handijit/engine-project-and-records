import { ProgramRefusalError } from "@handijitcom/app-kit";
import type { Engine } from "@handijitcom/app-kit/program-react";
import type { ImportSheet } from "@handijitcom/app-kit/records";
import { suggestMapping } from "@handijitcom/data";
import { toast } from "@handijitcom/ui";

type Transfer = Engine["client"]["transfer"];

/** Why a file is not taken, as a refusal: a page says a refusal's sentence and hides any other error's. */
const refusal = (message: string): ProgramRefusalError =>
  new ProgramRefusalError({ ok: false, code: "INVALID", message });

/** Asks for a spreadsheet and reads its filled sheets, headers first; null when none was chosen. */
const pickFile = async (transfer: Transfer): Promise<ImportSheet | null> => {
  const { fileName, sheets, error } = await transfer.readSheet({
    withTime: true,
  });
  if (error !== null) throw refusal(error);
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
    throw refusal(
      "Bu dosyada satır yok. Başlıkları ve satırları olan bir dosya seçin."
    );
  return {
    fileName,
    headers: first.headers,
    rows: first.rows,
    ...(filled.length < 2 ? {} : { sheets: filled }),
  };
};

/** The columns of a small file a grid is filled from, by the headers offices give them. */
const pickColumns = async <Key extends string>(
  transfer: Transfer,
  columns: Readonly<Record<Key, readonly [string, ...string[]]>>
): Promise<readonly Readonly<Record<Key, unknown>>[] | null> => {
  const file = await pickFile(transfer);
  if (file === null) return null;
  const keys = Object.keys(columns) as Key[];
  const mapping = suggestMapping(
    file.headers,
    keys.map((key) => {
      const [label, ...aliases] = columns[key];
      return { key, label, aliases, required: true, type: "text" };
    })
  );
  const missing = keys.filter((key) => typeof mapping[key] !== "number");
  if (missing.length > 0)
    throw refusal(
      `Dosyada şu sütun bulunamadı: ${missing.map((key) => columns[key][0]).join(", ")}.`
    );
  return file.rows.map(
    (row) =>
      Object.fromEntries(
        keys.map((key) => [key, row[mapping[key] as number] ?? null])
      ) as Record<Key, unknown>
  );
};

export { pickColumns, pickFile };
