import { useNavigation } from "@handijitcom/app-kit/react";
import {
  MEASUREMENT_STATE_TONES,
  MEASUREMENT_STATES,
} from "@handijitcom/engine-project-and-records";
import type { MeasurementState } from "@handijitcom/engine-project-and-records";
import { StatusBadge } from "@handijitcom/ui";
import type { DataTableColumn } from "@handijitcom/ui";
import type { ReactElement } from "react";
import { useState } from "react";

import { labelIn, moneyText } from "../kit";
import { TabbedList } from "../parts/list";
import {
  dayText,
  measuredText,
  MeasurementDialog,
} from "../parts/measurement-dialog";
import type { Measurement } from "../parts/measurement-dialog";
import type { MeasurementsTab, Route } from "../routes";

const measurementBadge = (status: MeasurementState): ReactElement => (
  <StatusBadge tone={MEASUREMENT_STATE_TONES[status]}>
    {labelIn(MEASUREMENT_STATES, status)}
  </StatusBadge>
);

/** What a list of measurements says of each. */
const MEASUREMENT_COLUMNS: readonly DataTableColumn<Measurement>[] = [
  { key: "code", label: "No", render: (row) => row.code },
  { key: "measured_on", label: "Ölçü tarihi", render: dayText },
  {
    key: "work",
    readOnly: "page",
    label: "Kalem",
    isAlwaysVisible: true,
    render: (row) => `${row.line_code} ${row.line_description}`,
  },
  {
    key: "qty",
    label: "Miktar",
    isNumeric: true,
    isAlwaysVisible: true,
    render: (row) => measuredText(row.qty, row),
  },
  {
    key: "amount",
    readOnly: "computed",
    label: "Tutar",
    isMoney: true,
    render: (row) => (row.amount === null ? "" : moneyText(row.amount)),
  },
  {
    key: "taker",
    readOnly: "page",
    label: "İşi yapan",
    render: (row) => row.subcontract_name ?? "",
  },
  {
    key: "status",
    readOnly: "page",
    label: "Durum",
    render: (row) => measurementBadge(row.status),
  },
  {
    key: "payment_no",
    readOnly: "computed",
    label: "Hakediş",
    render: (row) =>
      row.payment_no === null ? "" : `${String(row.payment_no)}. hakediş`,
  },
  {
    key: "return_note",
    readOnly: "page",
    label: "İade nedeni",
    render: (row) => row.return_note ?? "",
  },
];

/** An approved measurement is in the ledger; a quantity out of measures is changed by them. */
const canEditMeasurement = (row: Measurement, key: string): boolean =>
  row.status !== "approved" && (key !== "qty" || row.measure_count === 0);

const TABS: readonly {
  readonly id: MeasurementsTab;
  readonly label: string;
  readonly none: string;
  readonly about: string;
}[] = [
  {
    id: "waiting",
    label: "Onay bekleyen",
    none: "Onay bekleyen ataşman yok.",
    about: "Şantiyede ölçtüğünüz işi yazın; onaylanınca yeşil deftere girer.",
  },
  {
    id: "returned",
    label: "İade edildi",
    none: "İade edilen ataşman yok.",
    about: "İade edilen ataşman düzeltilip onaylanır.",
  },
  {
    id: "approved",
    label: "Onaylı",
    none: "Onaylı ataşman yok.",
    about: "Yalnız onaylı ataşman yeşil deftere ve hakedişe girer.",
  },
  {
    id: "all",
    label: "Tümü",
    none: "Henüz ataşman yok.",
    about: "Şantiyede ölçtüğünüz işi yazın; onaylanınca yeşil deftere girer.",
  },
];

/** The states a tab lists. */
const STATES: Readonly<
  Record<Exclude<MeasurementsTab, "all">, readonly MeasurementState[]>
> = {
  waiting: ["entered", "in_review"],
  returned: ["returned"],
  approved: ["approved"],
};

/** Ataşmanlar: what was measured on every site, by where it stands on its way to the ledger. */
const MeasurementsPage = ({
  tab,
}: {
  readonly tab?: MeasurementsTab;
}): ReactElement => {
  const navigation = useNavigation<Route>();
  const [isAdding, setAdding] = useState(false);
  const add = {
    label: "Ataşman gir",
    isNew: true,
    onClick: () => setAdding(true),
  };
  return (
    <>
      <TabbedList<Measurement>
        record="measurement"
        canEdit={canEditMeasurement}
        title="Ataşmanlar"
        channel="measurement.measurement"
        tab={tab}
        onTab={(id) =>
          navigation.replace({
            view: "measurements",
            tab: id as MeasurementsTab,
          })
        }
        primaryAction={add}
        tabs={TABS.map(({ about, id, label, none }) => ({
          id,
          label,
          ...(id === "all" ? {} : { filters: { status: STATES[id] } }),
          empty: {
            title: none,
            description: about,
            ...(id === "waiting" || id === "all" ? { action: add } : {}),
          },
        }))}
        placeholder="Ataşman no, poz, sözleşme ya da firma"
        onOpen={({ id }) => navigation.navigate({ view: "measurement", id })}
        columns={[
          ...MEASUREMENT_COLUMNS.slice(0, 5),
          {
            key: "job",
            readOnly: "page",
            label: "Sözleşme",
            render: (row) => row.contract_name,
          },
          ...MEASUREMENT_COLUMNS.slice(5),
        ]}
        testId="measurements"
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

export {
  canEditMeasurement,
  MEASUREMENT_COLUMNS,
  measurementBadge,
  MeasurementsPage,
};
