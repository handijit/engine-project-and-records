import {
  ProgramRecordDialog,
  useEngine,
  useFormSave,
  useLoad,
} from "@handijitcom/app-kit/program-react";
import {
  PatternState,
  RecordPage,
  TableCard,
  useNavigation,
  WriteFormDialog,
} from "@handijitcom/app-kit/react";
import {
  ESTIMATE_STATE_TONES,
  ESTIMATE_STATES,
  ITEM_KINDS,
} from "@handijitcom/engine-project-and-records";
import type {
  EstimateSheet as Sheet,
  ItemDifference,
} from "@handijitcom/engine-project-and-records";
import {
  Alert,
  Button,
  ConfirmDialog,
  DataTable,
  Field,
  Select,
  toast,
  UISize,
  UIVariant,
} from "@handijitcom/ui";
import type { ReactElement } from "react";
import { useState } from "react";

import {
  act,
  labelIn,
  LIST_LIMIT,
  moneyText,
  priceText,
  qtyText,
  useLanding,
} from "../kit";
import type { Page } from "../kit";
import type { EstimateTab, Route } from "../routes";
import { estimateBadge } from "./EstimatesPage";
import type { Estimate } from "./EstimatesPage";
import { EstimateSheet } from "./EstimateSheet";

type PriceList = { readonly id: string; readonly title: string };

/** "Yeniden fiyatla": the same works with another list's prices, as a new revision. */
const RepriceDialog = ({
  estimate,
  onClose,
}: {
  readonly estimate: Estimate;
  readonly onClose: () => void;
}): ReactElement => {
  const { call } = useEngine();
  const land = useLanding();
  const [list, setList] = useState("");
  const save = useFormSave(["priceList"]);
  const lists = useLoad(
    () =>
      call<Page<PriceList>>("pricebook.price-list:list", { limit: LIST_LIMIT }),
    []
  );
  return (
    <WriteFormDialog
      isOpen
      onClose={onClose}
      title="Yeniden fiyatla"
      description="Yeni bir revizyon açılır; bu revizyon olduğu gibi saklanır."
      submitLabel="Yeniden fiyatla"
      isSubmitting={save.isSaving}
      error={save.error}
      onSubmit={async () => {
        let made: { id: string; missing: { code: string }[] } | undefined;
        const isDone = await save.run(
          async () => {
            made = await call("estimate.reprice", {
              estimate: estimate.id,
              priceList: list,
            });
          },
          list === ""
            ? [{ field: "priceList", message: "Fiyat listesini seçin." }]
            : []
        );
        if (!isDone || made === undefined) return;
        toast.success("Keşif yeniden fiyatlandı.");
        onClose();
        land({
          view: "estimate",
          id: made.id,
          tab: "revisions",
          missing: made.missing.map(({ code }) => code),
        });
      }}
      testId="reprice-dialog"
    >
      <Field
        label="Fiyat listesi"
        isRequired
        error={save.fieldError("priceList")}
      >
        {(control) => (
          <Select
            {...control}
            label="Fiyat listesi"
            value={list}
            onChange={setList}
            options={[
              { value: "", label: "Seçin" },
              ...(lists.data?.rows ?? []).map(({ id, title }) => ({
                value: id,
                label:
                  id === estimate.price_list ? `${title} (şimdiki)` : title,
              })),
            ]}
          />
        )}
      </Field>
    </WriteFormDialog>
  );
};

type Materials = {
  readonly rows: readonly {
    readonly id: string;
    readonly code: string;
    readonly description: string;
    readonly unit: string;
    readonly kind: string;
    readonly qty: number;
  }[];
  readonly without: number;
};

/** Malzeme ihtiyacı: what the analysed prices of the estimate take. */
const MaterialsTab = ({
  estimate,
}: {
  readonly estimate: string;
}): ReactElement => {
  const { call } = useEngine();
  const load = useLoad(
    () => call<Materials>("estimate.materials", { estimate }),
    [estimate]
  );
  const { rows = [], without = 0 } = load.data ?? {};
  return (
    <TableCard
      {...(without === 0
        ? {}
        : {
            footer: `${String(without)} pozun analizi yok; malzemesi bu listede değildir.`,
          })}
    >
      <PatternState
        isLoading={load.isLoading && load.data === null}
        error={load.error}
        onRetry={load.reload}
      >
        <DataTable<Materials["rows"][number]>
          label="Malzeme ihtiyacı"
          rows={[...rows]}
          getRowKey={(row) => row.id}
          emptyMessage="Analizi olan poz yok. Malzeme ihtiyacı, analizle yapılan yeni birim fiyatlardan hesaplanır."
          columns={[
            { key: "code", label: "Rayiç no", render: (row) => row.code },
            {
              key: "description",
              label: "Tanım",
              isAlwaysVisible: true,
              render: (row) => row.description,
            },
            {
              key: "kind",
              label: "Tür",
              render: (row) => labelIn(ITEM_KINDS, row.kind),
            },
            {
              key: "qty",
              label: "Miktar",
              isNumeric: true,
              isAlwaysVisible: true,
              render: (row) => `${qtyText(row.qty)} ${row.unit}`,
            },
          ]}
        />
      </PatternState>
    </TableCard>
  );
};

const signed = (value: number, text: string): string =>
  value > 0 ? `+${text}` : text;

/** Revizyonlar: the estimate's revisions, and what differs from one of them to this one. */
const RevisionsTab = ({
  estimate,
  revisions,
}: {
  readonly estimate: Estimate;
  readonly revisions: readonly Estimate[];
}): ReactElement => {
  const { call } = useEngine();
  const navigation = useNavigation<Route>();
  const others = revisions.filter(({ id }) => id !== estimate.id);
  const before =
    others.find(({ revision }) => revision < estimate.revision) ?? others[0];
  const [chosen, setChosen] = useState<string | null>(null);
  const against = chosen ?? before?.id ?? null;
  const load = useLoad(
    () =>
      against === null
        ? Promise.resolve([])
        : call<readonly ItemDifference[]>("estimate.compare", {
            before: against,
            after: estimate.id,
          }),
    [against, estimate.id]
  );
  const changed = (load.data ?? []).filter(
    ({ after, amountDifference, before: old, qtyDifference }) =>
      after === null ||
      old === null ||
      amountDifference !== 0 ||
      qtyDifference !== 0
  );
  return (
    <>
      <TableCard title="Revizyonlar">
        <DataTable<Estimate>
          label="Revizyonlar"
          rows={[...revisions]}
          getRowKey={(row) => row.id}
          onRowActivate={({ id }) =>
            navigation.navigate({ view: "estimate", id })
          }
          columns={[
            {
              key: "revision",
              label: "Revizyon",
              isAlwaysVisible: true,
              render: (row) =>
                row.id === estimate.id
                  ? `${String(row.revision)} (açık olan)`
                  : String(row.revision),
            },
            {
              key: "status",
              label: "Durum",
              render: (row) => estimateBadge(row.status),
            },
            {
              key: "lines",
              label: "Poz",
              isNumeric: true,
              render: (row) => row.line_count.toLocaleString("tr"),
            },
            {
              key: "total",
              label: "Yaklaşık maliyet",
              isMoney: true,
              isAlwaysVisible: true,
              render: (row) => moneyText(row.total),
            },
          ]}
        />
      </TableCard>
      {against !== null && (
        <TableCard
          title="Fark"
          toolbar={
            <Select
              label="Şununla karşılaştır"
              value={against}
              onChange={setChosen}
              options={others.map(({ id, revision }) => ({
                value: id,
                label: `Revizyon ${String(revision)} ile karşılaştır`,
              }))}
            />
          }
          {...(load.data === null
            ? {}
            : {
                footer: `Toplam fark ${moneyText(changed.reduce((sum, row) => sum + row.amountDifference, 0))}`,
              })}
        >
          <PatternState
            isLoading={load.isLoading && load.data === null}
            error={load.error}
            onRetry={load.reload}
          >
            <DataTable<ItemDifference>
              label="Fark"
              rows={changed}
              getRowKey={(row) => row.code}
              emptyMessage="İki revizyon arasında fark yok."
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
                {
                  key: "before",
                  label: "Eski miktar",
                  isNumeric: true,
                  render: (row) =>
                    row.before === null ? "Yoktu" : qtyText(row.before.qty),
                },
                {
                  key: "after",
                  label: "Yeni miktar",
                  isNumeric: true,
                  render: (row) =>
                    row.after === null ? "Çıkarıldı" : qtyText(row.after.qty),
                },
                {
                  key: "price-before",
                  label: "Eski fiyat (TL)",
                  isNumeric: true,
                  render: (row) =>
                    typeof row.before?.unitPrice === "number"
                      ? priceText(row.before.unitPrice)
                      : "",
                },
                {
                  key: "price-after",
                  label: "Yeni fiyat (TL)",
                  isNumeric: true,
                  render: (row) =>
                    typeof row.after?.unitPrice === "number"
                      ? priceText(row.after.unitPrice)
                      : "",
                },
                {
                  key: "difference",
                  label: "Tutar farkı",
                  isMoney: true,
                  isAlwaysVisible: true,
                  render: (row) =>
                    signed(
                      row.amountDifference,
                      moneyText(row.amountDifference)
                    ),
                },
              ]}
            />
          </PatternState>
        </TableCard>
      )}
    </>
  );
};

type Paper = {
  readonly key: string;
  readonly name: string;
  readonly about: string;
  readonly output: string;
  readonly params?: Readonly<Record<string, unknown>>;
  readonly hasExcel?: boolean;
};
const PAPERS: readonly Paper[] = [
  {
    key: "summary",
    name: "Keşif özeti ve yaklaşık maliyet",
    about: "İş gruplarının toplamı ve pozların tutarı.",
    output: "estimate-summary",
    hasExcel: true,
  },
  {
    key: "take-off",
    name: "Metraj cetveli",
    about: "Her pozun ölçüleri ve düşümleri.",
    output: "quantity-sheet",
  },
  {
    key: "blank-bid",
    name: "Teklif cetveli, fiyatsız",
    about: "Taşeronun ya da satıcının dolduracağı cetvel.",
    output: "bid-schedule",
    params: { isPriced: false },
  },
  {
    key: "own-bid",
    name: "Teklif cetveli, fiyatlı",
    about: "Vereceğiniz teklif, keşifteki fiyatlarla.",
    output: "bid-schedule",
    params: { isPriced: true },
  },
];

/** Belgeler: the estimate's papers. */
const PapersTab = ({
  estimate,
}: {
  readonly estimate: string;
}): ReactElement => {
  const { excel, print } = useEngine();
  return (
    <TableCard>
      <DataTable<Paper>
        label="Belgeler"
        rows={[...PAPERS]}
        getRowKey={(row) => row.key}
        columns={[
          {
            key: "name",
            label: "Belge",
            isAlwaysVisible: true,
            render: (row) => row.name,
          },
          { key: "about", label: "İçinde", render: (row) => row.about },
          {
            key: "actions",
            srLabel: "İşlemler",
            isAlwaysVisible: true,
            render: ({ hasExcel, name, output, params }) => (
              <span className="construction-row-actions">
                {hasExcel === true && (
                  <Button
                    type="button"
                    variant={UIVariant.SECONDARY}
                    size={UISize.XSMALL}
                    onClick={() => void excel({ output, record: estimate })}
                  >
                    Excel’e aktar
                  </Button>
                )}
                <Button
                  type="button"
                  variant={UIVariant.SECONDARY}
                  size={UISize.XSMALL}
                  aria-label={`${name}: yazdır`}
                  onClick={() =>
                    void print({
                      output,
                      record: estimate,
                      ...(params === undefined ? {} : { params }),
                    })
                  }
                >
                  Yazdır
                </Button>
              </span>
            ),
          },
        ]}
      />
    </TableCard>
  );
};

/** An estimate: its works with their quantities, its revisions, its materials and its papers. */
const EstimatePage = ({
  id,
  tab = "lines",
  missing = [],
}: {
  readonly id: string;
  readonly tab?: EstimateTab;
  readonly missing?: readonly string[];
}): ReactElement => {
  const { call } = useEngine();
  const navigation = useNavigation<Route>();
  const land = useLanding();
  const [round, setRound] = useState(0);
  // The sheet is drawn anew only when its rows changed outside it: its cursor stays otherwise.
  const [drawn, setDrawn] = useState(0);
  const [dialog, setDialog] = useState<
    "edit" | "pick" | "remove" | "reprice" | null
  >(null);
  const load = useLoad(async () => {
    const [estimate, sheet, revisions] = await Promise.all([
      call<Estimate>("estimate.estimate:get", id),
      call<Sheet>("estimate.sheet", { estimate: id }),
      call<readonly Estimate[]>("estimate.revisions", { estimate: id }),
    ]);
    const list =
      estimate.price_list === null
        ? null
        : await call<PriceList>(
            "pricebook.price-list:get",
            estimate.price_list
          );
    return { estimate, sheet, revisions, list, drawn };
  }, [id, round]);
  const recount = (): void => setRound((value) => value + 1);
  const reload = (): void => {
    setDrawn((value) => value + 1);
    recount();
  };
  const close = (): void => setDialog(null);
  const data = load.data?.estimate.id === id ? load.data : null;
  const estimate = data?.estimate;
  const isDraft = estimate?.status === "draft";
  const isLast = data?.revisions[0]?.id === id;
  const revise = (): Promise<void> =>
    act(async () => {
      const made = await call<{ id: string }>("estimate.revise", {
        estimate: id,
      });
      toast.success("Yeni revizyon açıldı; önceki saklandı.");
      land({ view: "estimate", id: made.id });
    });
  const remove = (): Promise<void> =>
    act(async () => {
      const { version } = estimate as Estimate;
      const gone = await call<{ id: string; version: number }>(
        "estimate.estimate:remove",
        { id, version }
      );
      toast.success("Keşif silindi.", {
        action: {
          label: "Geri al",
          onClick: () =>
            void act(async () => {
              await call("estimate.estimate:restore", {
                id: gone.id,
                version: gone.version,
              });
              navigation.navigate({ view: "estimate", id });
            }),
        },
      });
      land({ view: "estimates" });
    });
  return (
    <>
      <RecordPage
        title={estimate?.name ?? "Keşif"}
        {...(estimate === undefined
          ? {}
          : {
              reference: estimate.reference,
              status: {
                label: labelIn(ESTIMATE_STATES, estimate.status),
                tone: ESTIMATE_STATE_TONES[estimate.status],
              },
              meta: [
                estimate.reference,
                data?.list?.title ?? "Fiyat listesi seçilmedi",
                `${String(data?.sheet.lines.length ?? 0)} poz`,
                `${moneyText(data?.sheet.total ?? 0)} (KDV hariç)`,
              ].join(" · "),
            })}
        back={{
          label: "Keşifler",
          onClick: () => navigation.navigate({ view: "estimates" }),
        }}
        actions={[
          ...(isDraft
            ? [
                {
                  id: "edit",
                  label: "Düzenle",
                  isWrite: true,
                  onSelect: () => setDialog("edit"),
                },
                {
                  id: "to-contract",
                  label: "Sözleşmeye aktar",
                  isWrite: true,
                  onSelect: () =>
                    navigation.navigate({ view: "contract-new", estimate: id }),
                },
                {
                  id: "import",
                  label: "Pozları dosyadan al",
                  isWrite: true,
                  onSelect: () =>
                    navigation.navigate({ view: "estimate-import", id }),
                },
              ]
            : []),
          ...(isLast
            ? [
                {
                  id: "revise",
                  label: "Revizyon aç",
                  isWrite: true,
                  onSelect: () => void revise(),
                },
                {
                  id: "reprice",
                  label: "Yeniden fiyatla",
                  isWrite: true,
                  onSelect: () => setDialog("reprice"),
                },
              ]
            : []),
          {
            id: "compare",
            label: "Farkı gör",
            onSelect: () =>
              navigation.replace({ view: "estimate", id, tab: "revisions" }),
          },
          ...(isDraft
            ? [
                {
                  id: "remove",
                  label: "Sil",
                  isWrite: true,
                  isDanger: true,
                  onSelect: () => setDialog("remove"),
                },
              ]
            : []),
        ]}
        isLoading={load.isLoading && data === null}
        error={load.error}
        onRetry={load.reload}
        activeTabId={tab}
        onTabChange={(next) =>
          navigation.replace({
            view: "estimate",
            id,
            tab: next as EstimateTab,
            missing,
          })
        }
        testId="estimate"
        tabs={[
          {
            id: "lines",
            label: "Pozlar",
            frame: "cards",
            content: data !== null && (
              <EstimateSheet
                key={`${id}-${String(data.drawn)}`}
                estimate={id}
                lines={data.sheet.lines}
                isReadOnly={!isDraft}
                onMeasure={(line) =>
                  navigation.navigate({ view: "take-off", line })
                }
                onPick={() => setDialog("pick")}
                onChanged={recount}
                onReplaced={reload}
              />
            ),
          },
          {
            id: "materials",
            label: "Malzeme ihtiyacı",
            frame: "cards",
            content: <MaterialsTab key={round} estimate={id} />,
          },
          {
            id: "revisions",
            label: "Revizyonlar",
            ...(data === null ? {} : { count: data.revisions.length }),
            frame: "cards",
            content: data !== null && (
              <>
                {missing.length > 0 && (
                  <Alert
                    tone="warning"
                    title={`${String(missing.length)} poz yeni listede yok; eski fiyatıyla kaldı`}
                  >
                    {missing.join(", ")}
                  </Alert>
                )}
                <RevisionsTab
                  estimate={data.estimate}
                  revisions={data.revisions}
                />
              </>
            ),
          },
          {
            id: "papers",
            label: "Belgeler",
            frame: "cards",
            content: <PapersTab estimate={id} />,
          },
        ]}
      />
      {dialog === "edit" && estimate !== undefined && (
        <ProgramRecordDialog
          record="estimate"
          row={estimate}
          fields={["name", "price_list"]}
          title="Keşfi düzenle"
          onClose={close}
          onSaved={() => {
            close();
            reload();
          }}
        />
      )}
      {dialog === "pick" && (
        <ProgramRecordDialog
          record="estimate_line"
          fields={["group_name", "item", "qty"]}
          omitted={["estimate", "code"]}
          initial={{
            estimate: id,
            group_name: data?.sheet.lines.at(-1)?.group_name ?? "",
          }}
          title="Listeden poz ekle"
          submitLabel="Ekle"
          onClose={close}
          onSaved={() => {
            close();
            reload();
          }}
        />
      )}
      {dialog === "reprice" && estimate !== undefined && (
        <RepriceDialog estimate={estimate} onClose={close} />
      )}
      {dialog === "remove" && estimate !== undefined && (
        <ConfirmDialog
          isOpen
          variant="destructive"
          title={`${estimate.reference} silinsin mi?`}
          description="Sildikten hemen sonra çıkan iletiden geri alabilirsiniz. Önceki revizyon varsa yeniden taslak olur."
          confirmLabel="Sil"
          onClose={close}
          onConfirm={remove}
        />
      )}
    </>
  );
};

export { EstimatePage };
