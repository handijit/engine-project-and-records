import { uniqueKey } from "@handijitcom/data";
import type { DataContext } from "@handijitcom/data/sqlite";
import { plainWord } from "@handijitcom/engine-project-and-records";
import type { ListKind } from "@handijitcom/engine-project-and-records";

const wordKey = (text: string): string => uniqueKey(plainWord(text));

/** Whether a live row of the table has these values, `id` left out. */
const isTaken = (
  { db }: Pick<DataContext, "db">,
  table: string,
  where: string,
  params: readonly (string | null)[],
  id: string | undefined
): boolean =>
  db
    .prepare(
      `SELECT 1 FROM ${table} WHERE ${where} AND id <> ? AND deleted_at IS NULL`
    )
    .get(...params, id ?? "") !== undefined;

/** A word as its small list writes it (`m2` is `m²`); one the list lacks stays as it came. */
const listWord = (
  { db }: Pick<DataContext, "db">,
  kind: ListKind,
  word: string
): string =>
  (
    db
      .prepare(
        "SELECT name FROM construction_list_value WHERE kind = ? AND name_key = ? AND deleted_at IS NULL"
      )
      .get(kind, wordKey(word)) as { name: string } | undefined
  )?.name ?? word;

export { isTaken, listWord, wordKey };
