import { formatDay } from "@handijitcom/app-kit";
import {
  useSettingsForm,
  type SettingsSectionState,
} from "@handijitcom/app-kit/program-react";
import { RulesPanel, useNavigation } from "@handijitcom/app-kit/react";
import {
  BAR_LISTS,
  PAYMENT_FORMS,
  PAYMENT_STATE_TONES,
  PAYMENT_STATES,
} from "@handijitcom/engine-project-and-records";
import type {
  PaymentRow,
  PaymentState,
} from "@handijitcom/engine-project-and-records";
import {
  Field,
  FormGrid,
  FormGridItem,
  Select,
  StatusBadge,
} from "@handijitcom/ui";
import type { DataTableColumn } from "@handijitcom/ui";
import type { ReactElement } from "react";
import { useState } from "react";

import { labelIn, LeftText, moneyText } from "../kit";
import { TabbedList } from "../parts/list";
import type { ListTab } from "../parts/list";
import { PaymentDialog } from "../parts/payment-dialog";
import type { PaymentsTab, Route } from "../routes";

const paymentBadge = (status: PaymentState): ReactElement => (
  <StatusBadge tone={PAYMENT_STATE_TONES[status]}>
    {labelIn(PAYMENT_STATES, status)}
  </StatusBadge>
);

/** Which of a contract's payments it is. */
const paymentName = ({
  is_opening,
  kind,
  no,
}: Pick<PaymentRow, "is_opening" | "kind" | "no">): string =>
  is_opening
    ? `${String(no)} (programdan önce)`
    : kind === "final"
      ? `${String(no)} (kesin)`
      : String(no);
const periodText = ({
  period_end,
  period_start,
}: Pick<PaymentRow, "period_end" | "period_start">): string =>
  `${formatDay(period_start)} – ${formatDay(period_end)}`;

/** Where a payment is opened: what was paid before the program stands on its contract. */
const paymentRoute = ({
  contract,
  id,
  is_opening,
}: Pick<PaymentRow, "contract" | "id" | "is_opening">): Route =>
  is_opening
    ? { view: "contract", id: contract, tab: "payments" }
    : { view: "payment", id };

/** What a list of payments says of each. */
const PAYMENT_COLUMNS: readonly DataTableColumn<PaymentRow>[] = [
  {
    key: "no",
    readOnly: "page",
    label: "Hakediş no",
    isAlwaysVisible: true,
    render: paymentName,
  },
  {
    key: "period",
    label: "Dönem",
    readOnly: "page",
    render: periodText,
  },
  {
    key: "e",
    readOnly: "computed",
    label: "Hakediş tutarı",
    isMoney: true,
    render: (row) => (row.status === "draft" ? "" : moneyText(row.e)),
  },
  {
    key: "payable",
    readOnly: "computed",
    label: "Ödenecek",
    isMoney: true,
    isAlwaysVisible: true,
    render: (row) =>
      row.status === "draft" || row.is_opening ? "" : moneyText(row.payable),
  },
  {
    key: "received",
    readOnly: "computed",
    label: "Alınan / ödenen",
    isMoney: true,
    render: (row) => (row.received === 0 ? "" : moneyText(row.received)),
  },
  {
    key: "left",
    readOnly: "computed",
    label: "Kalan",
    isMoney: true,
    isAlwaysVisible: true,
    render: (row) => <LeftText kurus={row.left} />,
  },
  {
    key: "status",
    label: "Durum",
    readOnly: "computed",
    render: (row) => paymentBadge(row.status),
  },
];

const FORM_KEYS = {
  main: "payment.form.main",
  subcontract: "payment.form.subcontract",
} as const;

/** Whose form a payment's report is printed in, by the contract's role. */
const useFormSettings = (): SettingsSectionState => {
  const settings = useSettingsForm<Readonly<Record<string, string>>>({
    keys: Object.values(FORM_KEYS),
    read: (values) =>
      Object.fromEntries(
        Object.values(FORM_KEYS).map((key) => [key, String(values[key] ?? "")])
      ),
    write: (form) => form,
  });
  const { form } = settings;
  const choice = (key: string, label: string, hint: string): ReactElement => (
    <FormGridItem span={6}>
      <Field label={label} hint={hint}>
        {(control) => (
          <Select
            {...control}
            label={label}
            value={form?.[key] ?? ""}
            onChange={(value) => settings.setForm({ ...form, [key]: value })}
            options={[...PAYMENT_FORMS]}
          />
        )}
      </Field>
    </FormGridItem>
  );
  return {
    isDirty: settings.isDirty,
    isSaving: settings.isSaving,
    onSave: settings.save,
    content: (
      <FormGrid>
        {choice(
          FORM_KEYS.main,
          "Ana sözleşmenin hakediş raporu",
          "İdareye ya da işverene verdiğiniz hakediş."
        )}
        {choice(
          FORM_KEYS.subcontract,
          "Taşeronun hakediş raporu",
          "Taşeronla imzaladığınız hakediş."
        )}
      </FormGrid>
    ),
  };
};
const PaymentRules = (): ReactElement => {
  const form = useFormSettings();
  return (
    <RulesPanel sections={[{ id: "form", label: "Belge biçimi", ...form }]} />
  );
};

/** The same three the bottom bar says. */
const moneyOf =
  (came: string): NonNullable<ListTab["totals"]> =>
  (sums) => {
    const { left, payable, received } = sums as Readonly<
      Record<"left" | "payable" | "received", number>
    >;
    return `Toplam ${moneyText(payable)} · ${came} ${moneyText(received)} · Kalan ${moneyText(left)}`;
  };

const TABS: readonly {
  readonly id: PaymentsTab;
  readonly label: string;
  readonly none: string;
  readonly filters?: ListTab["filters"];
  readonly totals?: ListTab["totals"];
}[] = [
  {
    id: "waiting",
    label: "Onay bekleyen",
    none: "Onay bekleyen hakediş yok.",
    filters: BAR_LISTS.waiting.filters,
  },
  {
    id: "receivable",
    label: "Parası gelmeyen",
    none: "Parası beklenen hakediş yok.",
    filters: { money: ["receivable"] },
    totals: moneyOf("Alınan"),
  },
  {
    id: "payable",
    label: "Ödenmeyen taşeron",
    none: "Ödenecek taşeron hakedişi yok.",
    filters: { money: ["payable"] },
    totals: moneyOf("Ödenen"),
  },
  {
    id: "approved",
    label: "Onaylı",
    none: "Onaylı hakediş yok.",
    filters: BAR_LISTS.total.filters,
    totals: moneyOf("Alınan"),
  },
  {
    id: "approved-sub",
    label: "Onaylı taşeron",
    none: "Onaylı taşeron hakedişi yok.",
    filters: BAR_LISTS.subPaid.filters,
    totals: moneyOf("Ödenen"),
  },
  { id: "all", label: "Tümü", none: "Henüz hakediş yok." },
];

/** Hakedişler: what is paid of every contract period by period, and whose form it is printed in. */
const PaymentsPage = ({
  tab,
}: {
  readonly tab?: PaymentsTab;
}): ReactElement => {
  const navigation = useNavigation<Route>();
  const [isAdding, setAdding] = useState(false);
  const add = { label: "Yeni hakediş", onClick: () => setAdding(true) };
  return (
    <>
      <TabbedList<PaymentRow>
        record="payment"
        title="Hakedişler"
        channel="payment.payment"
        tab={tab}
        onTab={(id) =>
          navigation.replace({ view: "payments", tab: id as PaymentsTab })
        }
        primaryAction={add}
        tabs={TABS.map(({ none, ...own }) => ({
          ...own,
          empty: {
            title: none,
            description:
              "Sözleşmeyi ve dönemin son gününü seçersiniz; tutarlar onaylı ataşmanlardan hesaplanır.",
            ...(own.id === "waiting" || own.id === "all"
              ? { action: add }
              : {}),
          },
        }))}
        panels={[{ id: "rules", label: "Kurallar", content: <PaymentRules /> }]}
        placeholder="İş, firma, telefon ya da sözleşme no"
        onOpen={(row) => navigation.navigate(paymentRoute(row))}
        columns={[
          {
            key: "job",
            label: "Sözleşme",
            readOnly: "page",
            isAlwaysVisible: true,
            render: (row) => row.contract_name,
          },
          {
            key: "party",
            label: "Karşı taraf",
            readOnly: "page",
            render: (row) => row.party ?? "",
          },
          ...PAYMENT_COLUMNS,
          {
            key: "phone",
            label: "Telefon",
            readOnly: "page",
            render: (row) => row.phone ?? "",
          },
        ]}
        testId="payments"
      />
      {isAdding && (
        <PaymentDialog
          onClose={() => setAdding(false)}
          onSaved={(id) => {
            setAdding(false);
            navigation.navigate({ view: "payment", id });
          }}
        />
      )}
    </>
  );
};

export { FORM_KEYS, PAYMENT_COLUMNS, paymentRoute, PaymentsPage, periodText };
