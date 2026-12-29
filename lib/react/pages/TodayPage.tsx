import { formatDay } from "@handijitcom/app-kit";
import {
  loadTiles,
  useEngine,
  useLoad,
  useSeen,
} from "@handijitcom/app-kit/program-react";
import {
  HomePage,
  StartChecklist,
  useNavigation,
  useReadOnly,
} from "@handijitcom/app-kit/react";
import type { HomeTile } from "@handijitcom/app-kit/react";
import { COMPANY_CHANNELS } from "@handijitcom/engine-kit";
import type {
  Today,
  TodayGroup,
} from "@handijitcom/engine-project-and-records";
import type { ReactElement } from "react";
import { useState } from "react";

import { moneyText } from "../kit";
import type { Page } from "../kit";
import { MeasurementDialog } from "../parts/measurement-dialog";
import type { Route } from "../routes";

/** What a waiting line is, and where it opens. */
const GROUPS: Readonly<
  Record<
    TodayGroup,
    { readonly label: string; readonly routeOf: (id: string) => Route }
  >
> = {
  late: {
    label: "Süresi geçti",
    routeOf: (id) => ({ view: "contract", id }),
  },
  approval: {
    label: "Onay bekliyor",
    routeOf: (id) => ({ view: "payment", id }),
  },
  draft: { label: "Eksiği var", routeOf: (id) => ({ view: "payment", id }) },
  due: {
    label: "Hakediş",
    routeOf: (id) => ({ view: "contract", id, tab: "payments" }),
  },
  returned: {
    label: "İade edildi",
    routeOf: (id) => ({ view: "measurement", id }),
  },
  review: {
    label: "Ataşman",
    routeOf: (id) => ({ view: "measurement", id }),
  },
  unreceived: {
    label: "Parası gelmedi",
    routeOf: (id) => ({ view: "payment", id }),
  },
  unpaid: {
    label: "Ödenmedi",
    routeOf: (id) => ({ view: "payment", id }),
  },
  objection: {
    label: "İtiraz",
    routeOf: (id) => ({ view: "payment", id, tab: "objections" }),
  },
};

/** Bugün: what waits on every site, the most pressing first, and the one main action. */
const TodayPage = (): ReactElement => {
  const { call } = useEngine();
  const navigation = useNavigation<Route>();
  const checklistSeen = useSeen("checklist");
  const isReadOnly = useReadOnly() !== null;
  const [isAdding, setAdding] = useState(false);
  const count = (channel: string) => (): Promise<Page<unknown>> =>
    call<Page<unknown>>(`${channel}:list`, { limit: 1 });
  const load = useLoad(
    () =>
      loadTiles({
        today: () => call<Today>("dashboard.today"),
        lists: count("pricebook.price-list"),
        contracts: count("contract.contract"),
        measurements: count("measurement.measurement"),
        company: () =>
          call<{ address: string | null; phone: string | null }>(
            COMPANY_CHANNELS.get
          ),
      }),
    []
  );
  const { data } = load;
  const items = data?.today?.items ?? [];
  const tile = (
    id: keyof Today["figures"],
    label: string,
    tone: NonNullable<HomeTile["tone"]>,
    route: Route
  ): HomeTile => ({
    id,
    label,
    tone,
    count: data?.today?.figures[id] ?? 0,
    onOpen: () => navigation.navigate(route),
  });
  const hasContract = (data?.contracts?.total ?? 0) > 0;
  const checklist = [
    {
      id: "company",
      label: "Firma bilgilerinizi girin",
      hint: "Hakediş ve ataşmanların başlığında firmanızın adı ve adresi yazar.",
      isDone: data?.company?.address != null || data?.company?.phone != null,
      onSelect: () =>
        navigation.navigate({ view: "settings", section: "company" }),
    },
    {
      id: "prices",
      label: "Birim fiyat listesini alın",
      hint: "Listeyi ekleyip Excel dosyasını seçin; keşif ve kalemler buradan dolar.",
      isDone: (data?.lists?.total ?? 0) > 0,
      onSelect: () => navigation.navigate({ view: "items", tab: "lists" }),
    },
    {
      id: "contract",
      label: "İlk sözleşmenizi açın",
      hint: "İş sürüyorsa önceki hakedişlerin toplamını da girebilirsiniz.",
      isDone: hasContract,
      onSelect: () => navigation.navigate({ view: "contract-new" }),
    },
    {
      id: "measurement",
      label: "İlk ataşmanı girin",
      hint: "Onaylanan ataşman yeşil deftere ve hakedişe girer.",
      isDone: (data?.measurements?.total ?? 0) > 0,
      onSelect: () =>
        hasContract
          ? setAdding(true)
          : navigation.navigate({ view: "contract-new" }),
    },
  ];
  const isStarting =
    data !== null &&
    checklistSeen.isSeen === false &&
    // Its steps all write.
    !isReadOnly &&
    checklist.some(({ isDone }) => !isDone);
  return (
    <>
      <HomePage
        {...(data?.today == null
          ? {}
          : { subtitle: formatDay(data.today.day) })}
        primaryAction={
          // A measurement is of a contract: the first of them comes before it.
          data === null || hasContract
            ? {
                label: "Ataşman gir",
                isNew: true,
                onClick: () => setAdding(true),
              }
            : {
                label: "Yeni sözleşme",
                onClick: () => navigation.navigate({ view: "contract-new" }),
              }
        }
        tiles={[
          tile("due", "Hakediş dönemi gelen sözleşme", "warning", {
            view: "contracts",
          }),
          tile("review", "Onay bekleyen ataşman", "info", {
            view: "measurements",
            tab: "waiting",
          }),
          tile("returned", "İade edilen ataşman", "danger", {
            view: "measurements",
            tab: "returned",
          }),
          tile("approval", "Onay bekleyen hakediş", "warning", {
            view: "payments",
            tab: "waiting",
          }),
          tile("unreceived", "Parası gelmeyen hakediş", "info", {
            view: "payments",
            tab: "receivable",
          }),
        ]}
        nextUp={items.map(({ amount, group, id, text, title, tone }) => ({
          id: `${group}-${id}`,
          title,
          meta: text,
          ...(amount === undefined ? {} : { amount: moneyText(amount) }),
          status: { label: GROUPS[group].label, tone },
          onOpen: () => navigation.navigate(GROUPS[group].routeOf(id)),
        }))}
        nextUpTitle="Bekleyenler"
        emptyNextUp={{
          text: "Bekleyen iş yok.",
          tip: "Dönemi gelen hakediş, onay bekleyen ataşman ve sonuçlanmayan itiraz burada görünür.",
        }}
        {...(isStarting
          ? {
              checklist: (
                <StartChecklist
                  items={checklist}
                  onDismiss={() => void checklistSeen.markSeen()}
                />
              ),
            }
          : {})}
        isLoading={load.isLoading && data === null}
        error={load.error}
        onRetry={load.reload}
        testId="today"
      />
      {isAdding && (
        <MeasurementDialog
          onClose={() => setAdding(false)}
          onSaved={({ id }) => {
            setAdding(false);
            navigation.navigate({ view: "measurement", id });
          }}
        />
      )}
    </>
  );
};

export { TodayPage };
