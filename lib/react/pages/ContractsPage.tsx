import { formatDay, todayIso } from "@handijitcom/app-kit";
import { useNavigation } from "@handijitcom/app-kit/react";
import {
  BAR_LISTS,
  CONTRACT_KINDS,
  CONTRACT_ROLES,
  CONTRACT_STATE_TONES,
  CONTRACT_STATES,
  DEDUCTION_BASES,
  DEDUCTION_TEMPLATES,
  FIRM_KINDS,
} from "@handijitcom/engine-project-and-records";
import type { ContractState } from "@handijitcom/engine-project-and-records";
import { StatusBadge } from "@handijitcom/ui";
import type { ReactElement } from "react";

import { labelIn, LeftText, moneyText, rateText } from "../kit";
import { TabbedList } from "../parts/list";
import { SmallList } from "../parts/small-list";
import type { ContractsTab, Route } from "../routes";

type Contract = Readonly<Record<string, unknown>> & {
  readonly id: string;
  readonly version: number;
  readonly code: string;
  readonly name: string;
  /** The firm of a subcontract. */
  readonly doer: string | null;
  readonly role: "main" | "subcontract";
  readonly parent: string | null;
  readonly employer: string | null;
  readonly contractor: string | null;
  readonly kind: "unit_price" | "lump_sum";
  readonly signed_on: string;
  readonly end_on: string | null;
  readonly due_on: string | null;
  readonly amount: number;
  readonly vat_rate: number;
  readonly advance_amount: number;
  readonly price_escalation: boolean;
  readonly status: ContractState;
  readonly status_on: string | null;
  readonly line_count: number;
  readonly line_total: number;
  readonly done_amount: number;
  readonly last_payment: number | null;
  /** The other side: who pays a main contract, who is paid for a subcontract. */
  readonly party: string | null;
  readonly phone: string | null;
  /** The firm itself pays its payments. */
  readonly is_owed: boolean;
  /** What came of its payments or was paid for them, and what is left of them. */
  readonly received: number;
  readonly left: number | null;
  /** A month is over with work in it that no payment has. */
  readonly is_payment_due: boolean;
};
type Firm = {
  readonly id: string;
  readonly version: number;
  readonly name: string;
  readonly kind: string;
  readonly phone: string | null;
  readonly contract_count: number;
};
type TemplateRow = {
  readonly id: string;
  readonly version: number;
  readonly template: string;
  readonly label: string;
  readonly base: string;
  readonly rate: number | null;
};

/** The fields of a firm's dialog. */
const FIRM_FIELDS = [
  "name",
  "kind",
  "tax_number",
  "phone",
  "email",
  "address",
  "notes",
] as const;

/** A contract past its last day is late until its acceptance. */
const contractState = ({
  due_on,
  status,
}: Pick<Contract, "due_on" | "status">): {
  readonly label: string;
  readonly tone: "danger" | (typeof CONTRACT_STATE_TONES)[ContractState];
} =>
  status === "active" && due_on !== null && due_on < todayIso()
    ? { label: "Süresi geçti", tone: "danger" }
    : {
        label: labelIn(CONTRACT_STATES, status),
        tone: CONTRACT_STATE_TONES[status],
      };
/** A contract that is finally accepted is closed. */
const canEditContract = ({ status }: Contract): boolean =>
  status !== "final_accepted";
const contractBadge = (contract: Contract): ReactElement => {
  const { label, tone } = contractState(contract);
  return <StatusBadge tone={tone}>{label}</StatusBadge>;
};

const Firms = (): ReactElement => (
  <SmallList<Firm>
    record="firm"
    channel="party.account"
    nameOf={(row) => row.name}
    label="Firmalar"
    addLabel="Yeni firma"
    emptyMessage="Henüz firma yok. İdareyi, işvereni ve taşeronları ekleyin."
    fields={FIRM_FIELDS}
    columns={[
      {
        key: "name",
        label: "Ad",
        isAlwaysVisible: true,
        render: (row) => row.name,
      },
      {
        key: "kind",
        label: "Tür",
        render: (row) => labelIn(FIRM_KINDS, row.kind),
      },
      { key: "phone", label: "Telefon", render: (row) => row.phone ?? "" },
      {
        key: "count",
        readOnly: "computed",
        label: "Sözleşme",
        isNumeric: true,
        render: (row) => row.contract_count.toLocaleString("tr"),
      },
    ]}
  />
);

const Templates = (): ReactElement => (
  <SmallList<TemplateRow>
    record="deduction_template"
    channel="contract.deduction-template"
    nameOf={(row) => row.label}
    label="Kesinti şablonları"
    addLabel="Yeni kesinti"
    emptyMessage="Şablonlarda kesinti yok."
    fields={["template", "label", "kind", "base", "rate", "basis"]}
    columns={[
      {
        key: "template",
        label: "Şablon",
        render: (row) => labelIn(DEDUCTION_TEMPLATES, row.template),
      },
      {
        key: "label",
        label: "Kesinti",
        isAlwaysVisible: true,
        render: (row) => row.label,
      },
      {
        key: "base",
        label: "Neyin üzerinden",
        render: (row) => labelIn(DEDUCTION_BASES, row.base),
      },
      {
        key: "rate",
        label: "Oran",
        isNumeric: true,
        render: (row) => rateText(row.rate),
      },
    ]}
  />
);

const TABS: readonly {
  readonly id: ContractsTab;
  readonly label: string;
  readonly none: string;
}[] = [
  { id: "active", label: "Devam eden", none: "Devam eden sözleşme yok." },
  {
    id: "provisional_accepted",
    label: "Geçici kabul",
    none: "Geçici kabulü yapılan sözleşme yok.",
  },
  {
    id: "final_accepted",
    label: "Kesin kabul",
    none: "Kesin kabulü yapılan sözleşme yok.",
  },
  { id: "all", label: "Tümü", none: "Henüz sözleşme yok." },
];

/** Sözleşmeler: every contract by its state, the firms and the deductions they start from. */
const ContractsPage = ({
  tab,
}: {
  readonly tab?: ContractsTab;
}): ReactElement => {
  const navigation = useNavigation<Route>();
  const add = {
    label: "Yeni sözleşme",
    onClick: () => navigation.navigate({ view: "contract-new" }),
  };
  return (
    <TabbedList<Contract>
      record="contract"
      canEdit={canEditContract}
      title="Sözleşmeler"
      channel="contract.contract"
      tab={tab}
      onTab={(id) =>
        navigation.replace({ view: "contracts", tab: id as ContractsTab })
      }
      primaryAction={add}
      tabs={TABS.map(({ id, label, none }) => ({
        id,
        label,
        ...(id === "all"
          ? {}
          : {
              filters:
                id === "active" ? BAR_LISTS.running.filters : { status: [id] },
            }),
        empty: {
          title: none,
          description:
            "Sözleşmenin kalemlerini, kesintilerini ve iş programını bir kez girersiniz; hakedişler buradan hesaplanır.",
          ...(id === "active" || id === "all" ? { action: add } : {}),
        },
      }))}
      panels={[
        { id: "firms", label: "Firmalar", content: <Firms /> },
        {
          id: "templates",
          label: "Kesinti şablonları",
          content: <Templates />,
        },
      ]}
      placeholder="İş, firma, telefon, sözleşme no ya da İKN"
      onOpen={({ id }) => navigation.navigate({ view: "contract", id })}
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
          key: "parties",
          readOnly: "page",
          label: "Sözleşme",
          render: (row) =>
            `${row.doer === null ? labelIn(CONTRACT_ROLES, row.role) : `Taşeron: ${row.doer}`}, ${labelIn(CONTRACT_KINDS, row.kind).toLocaleLowerCase("tr")}`,
        },
        {
          key: "party",
          label: "Karşı taraf",
          readOnly: "page",
          render: (row) => row.party ?? "",
        },
        {
          key: "amount",
          label: "Bedel",
          isMoney: true,
          isAlwaysVisible: true,
          render: (row) => moneyText(row.amount),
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
          readOnly: "page",
          render: contractBadge,
        },
        {
          key: "done",
          readOnly: "computed",
          label: "Gerçekleşen",
          isNumeric: true,
          render: (row) => shareText(row),
        },
        {
          key: "payment",
          readOnly: "computed",
          label: "Son hakediş",
          render: (row) =>
            row.is_payment_due ? (
              <StatusBadge tone="warning">
                {`${String((row.last_payment ?? 0) + 1)}. hakedişin dönemi geldi`}
              </StatusBadge>
            ) : (
              (row.last_payment ?? "")
            ),
        },
        {
          key: "due_on",
          readOnly: "computed",
          label: "İşin bitimi",
          render: (row) => (row.due_on === null ? "" : formatDay(row.due_on)),
        },
        {
          key: "phone",
          label: "Telefon",
          readOnly: "page",
          render: (row) => row.phone ?? "",
        },
      ]}
      testId="contracts"
    />
  );
};

/** How much of the contract amount is made, as a percent. */
const shareText = ({
  amount,
  done_amount,
}: Pick<Contract, "amount" | "done_amount">): string =>
  `%${((done_amount / amount) * 100).toLocaleString("tr", { maximumFractionDigits: 1 })}`;

export type { Contract };
export {
  canEditContract,
  contractBadge,
  ContractsPage,
  contractState,
  FIRM_FIELDS,
  shareText,
};
