import { formatDay, todayIso } from "@handijitcom/app-kit";
import {
  ListPage,
  useNavigation,
  useTabState,
  WriteButton,
} from "@handijitcom/app-kit/react";
import {
  ListCount,
  ProgramRecordDialog,
  readAll,
  sayError,
  useEngine,
  useLoad,
  useMoreList,
} from "@handijitcom/app-kit/program-react";
import { LIST_COUNT_LIMIT } from "@handijitcom/engine-kit";
import {
  ITEM_KINDS,
  ITEM_SOURCES,
} from "@handijitcom/engine-project-and-records";
import { DataTable, Select, toast, UISize, UIVariant } from "@handijitcom/ui";
import type { ReactElement, ReactNode } from "react";
import { useEffect, useState } from "react";

import {
  labelIn,
  priceText,
  ratioText,
  SOURCE_EDITOR,
  UNIT_EDITOR,
  useLanding,
} from "../kit";
import type { Named } from "../kit";
import { useRecordColumns, useUnitCell } from "../parts/cells";
import { RemoveButton, SmallList } from "../parts/small-list";
import type { ItemsTab, Route } from "../routes";

type PriceList = {
  readonly id: string;
  readonly version: number;
  readonly title: string;
  readonly kind: "official" | "private";
  readonly published_on: string | null;
  readonly item_count: number;
};
type Item = {
  readonly id: string;
  readonly version: number;
  readonly label: string;
  readonly code: string;
  readonly description: string;
  readonly unit: string;
  readonly unit_price: number;
  readonly kind: string;
  readonly source: "official" | "private" | "new";
  readonly price_list: string | null;
};
type NewPrice = Omit<Item, "kind" | "label" | "price_list" | "source">;
type IndexValue = {
  readonly id: string;
  readonly version: number;
  readonly index_name: string;
  readonly month: string;
  readonly value: number;
  readonly source_note: string | null;
};

const TABS: readonly { readonly id: ItemsTab; readonly label: string }[] = [
  { id: "items", label: "Pozlar" },
  { id: "lists", label: "Fiyat listeleri" },
  { id: "new", label: "Yeni birim fiyatlar" },
  { id: "indices", label: "Endeksler" },
  { id: "groups", label: "İş grupları" },
  { id: "units", label: "Birimler" },
  { id: "sources", label: "Kurumlar" },
];

/** A small list of names. */
const NameList = ({
  record,
  channel,
  label,
  addLabel,
  emptyMessage,
}: {
  readonly record: string;
  readonly channel: string;
  readonly label: string;
  readonly addLabel: string;
  readonly emptyMessage: string;
}): ReactElement => (
  <SmallList<Named & { readonly version: number }>
    record={record}
    channel={channel}
    nameOf={(row) => row.name}
    label={label}
    addLabel={addLabel}
    emptyMessage={emptyMessage}
    fields={["name"]}
    columns={[
      {
        key: "name",
        label: "Ad",
        isAlwaysVisible: true,
        render: (row) => row.name,
      },
    ]}
  />
);

const PriceLists = (): ReactElement => {
  const navigation = useNavigation<Route>();
  return (
    <SmallList<PriceList>
      record="price_list"
      channel="pricebook.price-list"
      nameOf={(row) => row.title}
      label="Fiyat listeleri"
      addLabel="Yeni fiyat listesi"
      emptyMessage="Henüz fiyat listesi yok. Kurumu ve yılı yazıp ekleyin, sonra dosyasını içe alın."
      fields={["source", "year", "version_label", "kind", "published_on"]}
      initial={{ year: Number(todayIso().slice(0, 4)) }}
      renderField={SOURCE_EDITOR}
      rowActions={(row) => (
        <WriteButton
          type="button"
          variant={UIVariant.SECONDARY}
          size={UISize.XSMALL}
          onClick={(event) => {
            event.stopPropagation();
            navigation.navigate({ view: "price-import", list: row.id });
          }}
        >
          Listeyi içe al
        </WriteButton>
      )}
      columns={[
        {
          key: "title",
          label: "Liste",
          isAlwaysVisible: true,
          render: (row) => row.title,
        },
        {
          key: "published_on",
          label: "Yayım tarihi",
          render: (row) =>
            row.published_on === null ? "" : formatDay(row.published_on),
        },
        {
          key: "count",
          readOnly: "computed",
          label: "Poz",
          isNumeric: true,
          render: (row) => row.item_count.toLocaleString("tr"),
        },
      ]}
    />
  );
};

const PrintAnalysis = ({
  price,
}: {
  readonly price: NewPrice;
}): ReactElement => {
  const { print } = useEngine();
  return (
    <WriteButton
      isWrite={false}
      type="button"
      variant={UIVariant.SECONDARY}
      size={UISize.XSMALL}
      aria-label={`${price.code}: analizi yazdır`}
      onClick={(event) => {
        event.stopPropagation();
        return print({ output: "analysis", record: price.id });
      }}
    >
      Analizi yazdır
    </WriteButton>
  );
};

const NewPrices = (): ReactElement => {
  const [round, setRound] = useState(0);
  const unit = useUnitCell<NewPrice>("pricebook.new-price", {
    onChanged: () => setRound((value) => value + 1),
  });
  return (
    <SmallList<NewPrice>
      key={round}
      rowActions={(row) => <PrintAnalysis price={row} />}
      record="new_price"
      channel="pricebook.new-price"
      nameOf={(row) => row.code}
      label="Yeni birim fiyatlar"
      addLabel="Yeni birim fiyat"
      emptyMessage="Henüz yeni birim fiyat yok. Listelerde olmayan bir işin fiyatını burada yapın."
      fields={[
        "code",
        "unit",
        "description",
        "lines",
        "overhead_rate",
        "unit_price",
      ]}
      renderField={UNIT_EDITOR}
      columns={[
        {
          key: "code",
          label: "Poz no",
          isAlwaysVisible: true,
          render: (row) => row.code,
        },
        {
          key: "description",
          label: "Tanım",
          render: (row) => row.description,
        },
        { key: "unit", label: "Birim", render: (row) => row.unit, edit: unit },
        {
          key: "unit_price",
          label: "Birim fiyat",
          isMoney: true,
          render: (row) => `${priceText(row.unit_price)} TL`,
        },
      ]}
    />
  );
};

const Indices = (): ReactElement => (
  <SmallList<IndexValue>
    record="index_value"
    channel="pricebook.index-value"
    nameOf={(row) => `${row.index_name} ${row.month}`}
    label="Endeksler"
    addLabel="Yeni endeks değeri"
    emptyMessage="Henüz endeks yok. Fiyat farkı hesaplanan işler için TÜİK’in yayımladığı değerleri yazın."
    fields={["index_name", "month", "value", "source_note"]}
    columns={[
      {
        key: "month",
        label: "Ay",
        isAlwaysVisible: true,
        render: (row) => row.month,
      },
      { key: "index_name", label: "Endeks", render: (row) => row.index_name },
      {
        key: "value",
        label: "Değer",
        isNumeric: true,
        render: (row) => ratioText(row.value),
      },
      {
        key: "source_note",
        label: "Not",
        render: (row) => row.source_note ?? "",
      },
    ]}
  />
);

/** What each tab but the items' shows. */
const PANELS: Readonly<Record<Exclude<ItemsTab, "items">, ReactNode>> = {
  lists: <PriceLists />,
  new: <NewPrices />,
  indices: <Indices />,
  groups: (
    <NameList
      record="work_group"
      channel="pricebook.work-group"
      label="İş grupları"
      addLabel="Yeni iş grubu"
      emptyMessage="Henüz iş grubu yok."
    />
  ),
  units: (
    <NameList
      record="unit"
      channel="pricebook.unit"
      label="Birimler"
      addLabel="Yeni birim"
      emptyMessage="Henüz birim yok."
    />
  ),
  sources: (
    <NameList
      record="price_source"
      channel="pricebook.source"
      label="Kurumlar"
      addLabel="Yeni kurum"
      emptyMessage="Henüz kurum yok."
    />
  ),
};

/** Poz ve fiyatlar: the items of every price list, and the small lists they are kept by. */
const ItemsPage = ({
  tab = "items",
  item,
  list = "",
}: {
  readonly tab?: ItemsTab;
  readonly item?: string;
  readonly list?: string;
}): ReactElement => {
  const { call } = useEngine();
  const navigation = useNavigation<Route>();
  const land = useLanding();
  const [search, setSearch] = useTabState("search", "");
  const [priceList, setPriceList] = useTabState("list", list);
  const [dialog, setDialog] = useState<{ readonly row: Item | null } | null>(
    null
  );
  const lists = useLoad(
    () => readAll<PriceList>(call, "pricebook.price-list:list"),
    [tab]
  );
  const page = useMoreList<Item>(
    "pricebook.item:list",
    {
      filters: priceList === "" ? {} : { "price-list": [priceList] },
      ...(search === "" ? {} : { search, countLimit: LIST_COUNT_LIMIT }),
    },
    [tab]
  );
  const open = (row: Item): void => {
    if (row.source === "private") setDialog({ row });
    else if (row.source === "new")
      navigation.navigate({ view: "items", tab: "new" });
    else
      toast.info(
        "Kurum listesinin pozu değiştirilemez; yanlışsa silip yeniden ekleyin."
      );
  };
  useEffect(() => {
    // A found item is looked at in the list, alone.
    if (item === undefined) return;
    void call<Item>("pricebook.item:get", item).then(
      (row) => {
        setPriceList("");
        setSearch(row.code);
        // Looked at once: coming back to the tab leaves what is typed there since.
        land({ view: "items", tab: "items" }, "replace");
      },
      (cause: unknown) => {
        toast.error(sayError(cause));
      }
    );
  }, [call, item, land, setPriceList, setSearch]);
  const isOwn = ({ source }: Item): boolean => source === "private";
  const unit = useUnitCell<Item>("pricebook.item", {
    canEdit: isOwn,
    onChanged: page.reload,
  });
  const columns = useRecordColumns<Item>({
    record: "item",
    name: "code",
    // An institution's item is as it was published, a new price is made in its own tab.
    canEdit: isOwn,
    onOpen: open,
    onChanged: page.reload,
    columns: [
      {
        key: "code",
        label: "Poz no",
        isAlwaysVisible: true,
        render: (row) => row.code,
      },
      {
        key: "description",
        label: "Tanım",
        render: (row) => row.description,
      },
      { key: "unit", label: "Birim", render: (row) => row.unit, edit: unit },
      {
        key: "unit_price",
        label: "Birim fiyat",
        isMoney: true,
        render: (row) => `${priceText(row.unit_price)} TL`,
      },
      {
        key: "kind",
        label: "Tür",
        render: (row) => labelIn(ITEM_KINDS, row.kind),
      },
      {
        key: "price_list",
        label: "Liste",
        render: (row) =>
          lists.data?.find(({ id }) => id === row.price_list)?.title ??
          labelIn(ITEM_SOURCES, row.source),
      },
      {
        key: "actions",
        srLabel: "İşlemler",
        isPrintHidden: true,
        render: (row) =>
          row.source === "new" ? null : (
            <RemoveButton
              channel="pricebook.item"
              row={row}
              name={row.code}
              onRemoved={page.reload}
            />
          ),
      },
    ],
  });
  const owned = (lists.data ?? []).filter(({ kind }) => kind === "private");
  const hasLists = (lists.data?.length ?? 0) > 0;
  const newOne = {
    label: "Yeni poz",
    onClick: () => setDialog({ row: null }),
  };
  return (
    <>
      <ListPage
        title="Poz ve fiyatlar"
        {...(tab === "items"
          ? hasLists
            ? { primaryAction: newOne }
            : {}
          : { panel: PANELS[tab] })}
        tabs={{
          items: TABS.map((each) => ({ ...each })),
          activeId: tab,
          onChange: (id) =>
            navigation.replace({ view: "items", tab: id as ItemsTab }),
        }}
        actions={
          tab === "items" && hasLists ? (
            <Select
              label="Fiyat listesi"
              value={priceList}
              onChange={setPriceList}
              options={[
                { value: "", label: "Bütün listeler" },
                ...(lists.data ?? []).map(({ id, title }) => ({
                  value: id,
                  label: title,
                })),
              ]}
            />
          ) : undefined
        }
        search={{
          value: search,
          onChange: setSearch,
          placeholder: "Poz no ya da tanım",
        }}
        footer={{
          count: <ListCount list={page} />,
          hint: "Fiyatlar KDV hariçtir.",
        }}
        isLoading={page.isLoading && page.data === null}
        error={page.error}
        onRetry={page.reload}
        isEmpty={page.data?.rows.length === 0}
        isFiltered={search !== "" || priceList !== ""}
        onClearFilter={() => {
          setSearch("");
          setPriceList("");
        }}
        empty={{
          title: "Henüz poz yok.",
          description:
            "Önce fiyat listesini ekleyin; pozları kurumun Excel dosyasından gelir.",
          action: {
            label: "Fiyat listelerini aç",
            isWrite: false,
            onClick: () => navigation.replace({ view: "items", tab: "lists" }),
          },
        }}
        testId="items"
      >
        <DataTable<Item>
          label="Pozlar"
          rows={page.data?.rows ?? []}
          getRowKey={(row) => row.id}
          onRowActivate={open}
          columns={columns}
        />
      </ListPage>
      {dialog !== null && (
        <ProgramRecordDialog
          record="item"
          row={dialog.row}
          fields={[
            "price_list",
            "code",
            "unit",
            "description",
            "kind",
            "unit_price",
          ]}
          {...(dialog.row === null && owned[0] !== undefined
            ? { initial: { price_list: owned[0].id } }
            : {})}
          renderField={UNIT_EDITOR}
          title={dialog.row === null ? newOne.label : dialog.row.label}
          onClose={() => setDialog(null)}
          onSaved={() => {
            setDialog(null);
            page.reload();
            lists.reload();
          }}
        />
      )}
    </>
  );
};

export { ItemsPage };
