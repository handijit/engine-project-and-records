import { useEngine, useLoad } from "@handijitcom/app-kit/program-react";
import type { GridColumn } from "@handijitcom/app-kit/react";

import { LIST_LIMIT } from "../kit";
import type { Named, Page } from "../kit";

type Grouped = { readonly group_name: string };

const lower = (text: string): string => text.trim().toLocaleLowerCase("tr");

/** The work groups a sheet's rows have, then the small list's. */
const useGroupNames = (rows: readonly Grouped[]): readonly string[] => {
  const { call } = useEngine();
  const groups = useLoad(
    () => call<Page<Named>>("pricebook.work-group:list", { limit: LIST_LIMIT }),
    []
  );
  return [
    ...new Set([
      ...rows.map(({ group_name }) => group_name),
      ...(groups.data?.rows ?? []).map(({ name }) => name),
    ]),
  ].filter((name) => name !== "");
};

/** The one group whose name begins as typed, else what was typed. */
const groupOf = (typed: string, groups: readonly string[]): string => {
  const found = groups.filter((name) => lower(name).startsWith(lower(typed)));
  return found.length === 1 ? (found[0] as string) : typed.trim();
};

/** "İş grubu" of a sheet: the first letters of a group are enough. */
const groupColumn = <Row extends Grouped>(
  groups: readonly string[]
): GridColumn<Row> => ({
  key: "group_name",
  label: "İş grubu",
  width: "minmax(120px, 1.2fr)",
  render: (row) => row.group_name,
  edit: {
    text: (row) => row.group_name,
    parse: (text) =>
      text.trim() === ""
        ? { error: "İş grubunu yazın." }
        : { value: groupOf(text, groups) },
  },
});

export { groupColumn, useGroupNames };
