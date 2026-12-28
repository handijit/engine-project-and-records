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

/** The group a line goes to when none is said. */
const NO_GROUP = "Genel";

/** The work group of a new line that says none: the last line's. */
const lastGroup = (
  { db }: Pick<DataContext, "db">,
  table: string,
  parent: string,
  id: string
): string =>
  (
    db
      .prepare(
        `SELECT group_name FROM ${table} WHERE ${parent} = ? AND deleted_at IS NULL
          ORDER BY sort_order DESC, id DESC LIMIT 1`
      )
      .get(id) as { group_name: string } | undefined
  )?.group_name ?? NO_GROUP;

/** The number after the highest plain one of these. */
const nextNumber = (codes: readonly { readonly code: string }[]): string =>
  String(
    Math.max(
      0,
      ...codes.map(({ code }) => (/^\d{1,9}$/u.test(code) ? Number(code) : 0))
    ) + 1
  );

export { isTaken, lastGroup, listWord, nextNumber, wordKey };
