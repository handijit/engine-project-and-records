import { ProgramRecordDialog } from "@handijitcom/app-kit/program-react";
import { useNavigation } from "@handijitcom/app-kit/react";
import {
  ESTIMATE_STATE_TONES,
  ESTIMATE_STATES,
} from "@handijitcom/engine-project-and-records";
import type { EstimateState } from "@handijitcom/engine-project-and-records";
import { StatusBadge } from "@handijitcom/ui";
import type { ReactElement } from "react";
import { useState } from "react";

import { labelIn, moneyText } from "../kit";
import { TabbedList } from "../parts/list";
import type { EstimatesTab, Route } from "../routes";

type Estimate = {
  readonly id: string;
  readonly version: number;
  readonly reference: string;
  readonly code: string;
  readonly revision: number;
  readonly name: string;
  readonly price_list: string | null;
  readonly price_list_name: string | null;
  readonly total: number;
  readonly line_count: number;
  readonly status: EstimateState;
};

const estimateBadge = (status: EstimateState): ReactElement => (
  <StatusBadge tone={ESTIMATE_STATE_TONES[status]}>
    {labelIn(ESTIMATE_STATES, status)}
  </StatusBadge>
);

const TABS: readonly {
  readonly id: EstimatesTab;
  readonly label: string;
  readonly none: string;
}[] = [
  { id: "draft", label: "Taslak", none: "Üzerinde çalışılan keşif yok." },
  {
    id: "transferred",
    label: "Sözleşmeye aktarıldı",
    none: "Sözleşmeye aktarılan keşif yok.",
  },
  {
    id: "final",
    label: "Önceki revizyonlar",
    none: "Revize edilen keşif yok.",
  },
  { id: "all", label: "Tümü", none: "Henüz keşif yok." },
];

/** Keşifler: every estimate by its state. */
const EstimatesPage = ({
  tab,
}: {
  readonly tab?: EstimatesTab;
}): ReactElement => {
  const navigation = useNavigation<Route>();
  const [isAdding, setAdding] = useState(false);
  const add = { label: "Yeni keşif", onClick: () => setAdding(true) };
  return (
    <>
      <TabbedList<Estimate>
        record="estimate"
        name="name"
        title="Keşifler"
        channel="estimate.estimate"
        tab={tab}
        onTab={(id) =>
          navigation.replace({ view: "estimates", tab: id as EstimatesTab })
        }
        primaryAction={add}
        tabs={TABS.map(({ id, label, none }) => ({
          id,
          label,
          ...(id === "all" ? {} : { filters: { status: [id] } }),
          empty: {
            title: none,
            description:
              "Keşifte işin pozlarını ve metrajını yazarsınız; yaklaşık maliyeti program çıkarır.",
            ...(id === "draft" || id === "all" ? { action: add } : {}),
          },
        }))}
        placeholder="Keşif no ya da işin adı"
        onOpen={({ id }) => navigation.navigate({ view: "estimate", id })}
        columns={[
          {
            key: "code",
            label: "No",
            readOnly: "computed",
            render: (row) => row.code,
          },
          {
            key: "name",
            label: "İşin adı",
            isAlwaysVisible: true,
            render: (row) => row.name,
          },
          {
            key: "total",
            readOnly: "computed",
            label: "Yaklaşık maliyet",
            isMoney: true,
            isAlwaysVisible: true,
            render: (row) => moneyText(row.total),
          },
          {
            key: "revision",
            readOnly: "computed",
            label: "Revizyon",
            isNumeric: true,
            render: (row) => String(row.revision),
          },
          {
            key: "lines",
            readOnly: "computed",
            label: "Poz",
            isNumeric: true,
            render: (row) => row.line_count.toLocaleString("tr"),
          },
          {
            key: "status",
            readOnly: "computed",
            label: "Durum",
            render: (row) => estimateBadge(row.status),
          },
          {
            key: "price_list_name",
            readOnly: "page",
            label: "Fiyat listesi",
            render: (row) => row.price_list_name ?? "",
          },
        ]}
        testId="estimates"
      />
      {isAdding && (
        <ProgramRecordDialog
          record="estimate"
          fields={["name", "price_list"]}
          title="Yeni keşif"
          submitLabel="Keşfi aç"
          onClose={() => setAdding(false)}
          onSaved={(row) => {
            setAdding(false);
            navigation.navigate({ view: "estimate", id: String(row["id"]) });
          }}
        />
      )}
    </>
  );
};

export type { Estimate };
export { estimateBadge, EstimatesPage };
