import { useEngine, useLoad } from "@handijitcom/app-kit/program-react";
import { PatternState, TableCard } from "@handijitcom/app-kit/react";
import { monthText } from "@handijitcom/engine-project-and-records";
import type {
  SubCompareRow,
  VarianceMonth,
} from "@handijitcom/engine-project-and-records";
import { DataTable, StatusBadge } from "@handijitcom/ui";
import type { ReactElement } from "react";

import { moneyText, qtyText } from "../kit";
import type { Contract } from "./ContractsPage";

/** What the subcontracts made of the main contract's items, beside what it has itself. */
const SubCompareCard = ({
  contract,
}: {
  readonly contract: string;
}): ReactElement => {
  const { call } = useEngine();
  const load = useLoad(
    () => call<readonly SubCompareRow[]>("payment.subCompare", { contract }),
    [contract]
  );
  const rows = load.data ?? [];
  const over = rows.filter((row) => row.over > 0).length;
  return (
    <PatternState
      isLoading={load.isLoading && load.data === null}
      error={load.error}
      onRetry={load.reload}
    >
      <TableCard
        title="Poz karşılaştırması"
        footer={
          rows.length === 0
            ? null
            : over === 0
              ? "Taşeronlar hiçbir pozda ana sözleşmeyi aşmıyor. Hakedişe girmemiş miktarlar düzeltilebilir."
              : `${String(over)} pozda taşeronların toplamı ana sözleşmede yapılanı aşıyor. Hakedişe girmemiş miktarlar düzeltilebilir.`
        }
      >
        <DataTable<SubCompareRow>
          label="Poz karşılaştırması"
          rows={[...rows]}
          getRowKey={(row) => row.id}
          emptyMessage="Taşeronlarda ana sözleşmeyle aynı numaralı, miktarla ödenen poz yok."
          columns={[
            {
              key: "code",
              readOnly: "computed",
              label: "Poz no",
              render: (row) => row.code,
            },
            {
              key: "description",
              readOnly: "computed",
              label: "Tanım",
              isAlwaysVisible: true,
              render: (row) => row.description,
            },
            {
              key: "subs",
              readOnly: "computed",
              label: "Taşeron",
              render: (row) =>
                row.subs
                  .map(({ cum, name }) =>
                    row.subs.length === 1 ? name : `${name}: ${qtyText(cum)}`
                  )
                  .join(", "),
            },
            {
              key: "main",
              readOnly: "computed",
              label: "Ana sözleşmede yapılan",
              isNumeric: true,
              render: (row) => `${qtyText(row.main_cum)} ${row.unit}`,
            },
            {
              key: "sub",
              readOnly: "computed",
              label: "Taşeronlarda",
              isNumeric: true,
              isAlwaysVisible: true,
              render: (row) => `${qtyText(row.sub_cum)} ${row.unit}`,
            },
            {
              key: "over",
              readOnly: "computed",
              label: "Karşılaştırma",
              isAlwaysVisible: true,
              render: (row) =>
                row.over > 0 ? (
                  <StatusBadge tone="danger">
                    {`${qtyText(row.over)} ${row.unit} aşıyor`}
                  </StatusBadge>
                ) : (
                  <StatusBadge tone="success">Aşım yok</StatusBadge>
                ),
            },
            {
              key: "amount",
              readOnly: "computed",
              label: "Ana tutar − taşeron",
              isMoney: true,
              render: (row) => moneyText(row.main_amount - row.sub_amount),
            },
          ]}
        />
      </TableCard>
    </PatternState>
  );
};

/** What was made month by month beside the schedule; nothing while there is no schedule. */
const VarianceCard = ({
  contract,
}: {
  readonly contract: Contract;
}): ReactElement | null => {
  const { call } = useEngine();
  const load = useLoad(
    () =>
      call<readonly VarianceMonth[]>("payment.scheduleVariance", {
        contract: contract.id,
      }),
    [contract]
  );
  const rows = load.data ?? [];
  if (load.error === null && !rows.some(({ planned }) => planned > 0))
    return null;
  const last = rows.findLast(({ variance }) => variance !== null);
  return (
    <PatternState isLoading={false} error={load.error} onRetry={load.reload}>
      <TableCard
        title="Programa göre durum"
        footer={
          last === undefined
            ? "İş programı henüz başlamadı."
            : `Onaylı ataşmanlara göre; ${monthText(last.month)} sonuna kadar planlananla karşılaştırılır. Hakedişe girmemiş miktarlar düzeltilebilir.`
        }
      >
        <DataTable<VarianceMonth>
          label="Programa göre durum"
          rows={[...rows]}
          getRowKey={(row) => row.month}
          columns={[
            {
              key: "month",
              readOnly: "computed",
              label: "Ay",
              isAlwaysVisible: true,
              render: (row) => monthText(row.month),
            },
            {
              key: "planned",
              readOnly: "computed",
              label: "Planlanan",
              isMoney: true,
              render: (row) => moneyText(row.planned),
            },
            {
              key: "actual",
              readOnly: "computed",
              label: "Yapılan",
              isMoney: true,
              render: (row) =>
                row.actual === null ? "" : moneyText(row.actual),
            },
            {
              key: "planned_total",
              readOnly: "computed",
              label: "Planlanan toplam",
              isMoney: true,
              render: (row) => moneyText(row.planned_total),
            },
            {
              key: "actual_total",
              readOnly: "computed",
              label: "Yapılan toplam",
              isMoney: true,
              render: (row) =>
                row.actual_total === null ? "" : moneyText(row.actual_total),
            },
            {
              key: "behind",
              readOnly: "computed",
              label: "Geride",
              isMoney: true,
              isAlwaysVisible: true,
              render: ({ variance }) =>
                variance !== null && variance < 0 ? moneyText(-variance) : "",
            },
            {
              key: "ahead",
              readOnly: "computed",
              label: "İleride",
              isMoney: true,
              isAlwaysVisible: true,
              render: ({ variance }) =>
                variance !== null && variance > 0 ? moneyText(variance) : "",
            },
          ]}
        />
      </TableCard>
    </PatternState>
  );
};

export { SubCompareCard, VarianceCard };
