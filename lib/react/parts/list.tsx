import { ListPage } from "@handijitcom/app-kit/react";
import type { ListPageProps } from "@handijitcom/app-kit/react";
import {
  ListCount,
  useEngine,
  useLoad,
  useMoreList,
} from "@handijitcom/app-kit/program-react";
import type { CellRow } from "@handijitcom/app-kit/records";
import { LIST_COUNT_LIMIT } from "@handijitcom/engine-kit";
import { DataTable } from "@handijitcom/ui";
import type { DataTableColumn } from "@handijitcom/ui";
import type { ReactElement, ReactNode } from "react";
import { useState } from "react";

import type { Page } from "../kit";
import { useRecordColumns } from "./cells";

/** One tab of a list: which rows of the record it has. */
type ListTab = {
  readonly id: string;
  readonly label: string;
  readonly filters?: Readonly<Record<string, readonly unknown[]>>;
  readonly empty: NonNullable<ListPageProps["empty"]>;
  /** What stands under the tab of the record's `list.totals`, over every page. */
  readonly totals?: (sums: Readonly<Record<string, number>>) => string;
};

/**
 * A record's list by tabs, each counted, with one search box over the tab on screen. What is typed
 * by hand is edited in its cell (`useRecordColumns`).
 */
const TabbedList = <Row extends CellRow>({
  title,
  record,
  canEdit,
  channel,
  tabs,
  tab,
  onTab,
  placeholder,
  columns,
  name,
  onOpen,
  panels = [],
  primaryAction,
  ...page
}: {
  readonly title: string;
  /** The record: its definition's id. */
  readonly record: string;
  readonly canEdit?: (row: Row, key: string) => boolean;
  /** The column that opens a row when it is not the record's title. */
  readonly name?: string;
  /** The record's channel (`estimate.estimate`). */
  readonly channel: string;
  readonly tabs: readonly ListTab[];
  /** The tab on screen; none is the first. */
  readonly tab: string | undefined;
  readonly onTab: (id: string) => void;
  readonly placeholder: string;
  readonly columns: readonly DataTableColumn<Row>[];
  readonly onOpen: (row: Row) => void;
  readonly testId: string;
  /** The tabs that are a small list of their own, after the record's. */
  readonly panels?: readonly {
    readonly id: string;
    readonly label: string;
    readonly content: ReactNode;
  }[];
} & Pick<ListPageProps, "primaryAction">): ReactElement => {
  const { call } = useEngine();
  const [search, setSearch] = useState("");
  const panel = panels.find(({ id }) => id === tab);
  const current = tabs.find(({ id }) => id === tab) ?? (tabs[0] as ListTab);
  const counts = useLoad(
    async () =>
      Object.fromEntries(
        await Promise.all(
          tabs.map(async ({ id, filters = {} }) => [
            id,
            (await call<Page<Row>>(`${channel}:list`, { limit: 1, filters }))
              .total,
          ])
        )
      ) as Readonly<Record<string, number>>,
    [channel]
  );
  const list = useMoreList<Row>(`${channel}:list`, {
    filters: current.filters ?? {},
    ...(search === "" ? {} : { search, countLimit: LIST_COUNT_LIMIT }),
  });
  const { totals } = current;
  const sums = useLoad(
    () =>
      totals === undefined
        ? Promise.resolve(null)
        : call<{ readonly sums: Readonly<Record<string, number>> }>(
            `${channel}:totals`,
            {
              filters: current.filters ?? {},
              ...(search === "" ? {} : { search }),
            }
          ),
    [channel, current.id, search]
  );
  const shown = useRecordColumns<Row>({
    record,
    columns,
    ...(name === undefined ? {} : { name }),
    ...(canEdit === undefined ? {} : { canEdit }),
    onOpen,
    onChanged: () => {
      list.reload();
      counts.reload();
      sums.reload();
    },
  });
  return (
    <ListPage
      {...page}
      {...(panel !== undefined
        ? { panel: panel.content }
        : primaryAction === undefined
          ? {}
          : { primaryAction })}
      title={title}
      tabs={{
        items: [
          ...tabs.map(({ id, label }) => ({
            id,
            label,
            count: counts.data?.[id] ?? null,
          })),
          ...panels.map(({ id, label }) => ({ id, label })),
        ],
        activeId: panel?.id ?? current.id,
        onChange: (id) => {
          setSearch("");
          onTab(id);
        },
      }}
      search={{ value: search, onChange: setSearch, placeholder }}
      footer={{
        count: <ListCount list={list} />,
        ...(totals === undefined || sums.data === null
          ? {}
          : { hint: totals(sums.data.sums) }),
      }}
      isLoading={list.isLoading && list.data === null}
      error={list.error}
      onRetry={list.reload}
      isEmpty={list.data?.rows.length === 0}
      isFiltered={search !== ""}
      onClearFilter={() => setSearch("")}
      empty={current.empty}
    >
      <DataTable<Row>
        label={title}
        rows={[...(list.data?.rows ?? [])]}
        getRowKey={(row) => row.id}
        onRowActivate={onOpen}
        columns={shown}
      />
    </ListPage>
  );
};

export type { ListTab };
export { TabbedList };
