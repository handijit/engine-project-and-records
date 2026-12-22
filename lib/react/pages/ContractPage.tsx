import { formatDay, todayIso } from "@handijitcom/app-kit";
import {
  ProgramRecordDialog,
  useEngine,
  useFormSave,
  useLoad,
} from "@handijitcom/app-kit/program-react";
import {
  RecordPage,
  TableCard,
  useNavigation,
  WriteButton,
  WriteFormDialog,
} from "@handijitcom/app-kit/react";
import {
  CONTRACT_KINDS,
  CONTRACT_ROLES,
  CONTRACT_STATES,
} from "@handijitcom/engine-project-and-records";
import type { ContractLine } from "@handijitcom/engine-project-and-records";
import {
  Alert,
  Panel,
  ConfirmDialog,
  DataTable,
  DateField,
  EmptyState,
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
  qtyText,
  ratioText,
  useLanding,
} from "../kit";
import type { Page } from "../kit";
import { Facts } from "../parts/facts";
import type { ContractTab, Route } from "../routes";
import { LedgerTab, MeasurementsTab } from "./ContractLedger";
import { ContractSheet } from "./ContractSheet";
import { contractBadge, contractState, shareText } from "./ContractsPage";
import type { Contract } from "./ContractsPage";
import { CoefficientsCard, DeductionsCard, ScheduleTab } from "./ContractTerms";
import type { Terms } from "./ContractTerms";

const WHOLE = 1_000_000;

/** The contract's terms by the panel they are read and changed in. */
const PARTS = {
  parties: {
    title: "Taraflar",
    fields: [
      "name",
      "employer",
      "contractor",
      "contract_no",
      "is_public",
      "tender_no",
      "announced_on",
    ],
  },
  dates: {
    title: "Tarihler",
    fields: [
      "tender_date",
      "signed_on",
      "site_handover_on",
      "end_on",
      "extension_days",
    ],
  },
  value: {
    title: "Bedel ve avans",
    fields: [
      "kind",
      "amount",
      "vat_rate",
      "performance_bond_amount",
      "advance_amount",
      "advance_recovery_rate",
      "overhead_rate",
    ],
  },
  escalation: {
    title: "Fiyat farkı",
    fields: ["price_escalation", "escalation_b", "base_index_month"],
  },
  signers: {
    title: "Belgelerdeki imzalar",
    fields: ["prepared_by", "checked_by", "approved_by"],
  },
} as const;
type Part = keyof typeof PARTS;

/** What was paid before the program, as `contract.opening` answers it. */
type Opening = {
  readonly no: number;
  readonly periodEnd: string;
  readonly a: number;
  readonly b: number;
  readonly advance: number;
};

const StatusDialog = ({
  contract,
  onClose,
  onSaved,
}: {
  readonly contract: Contract;
  readonly onClose: () => void;
  readonly onSaved: () => void;
}): ReactElement => {
  const { call } = useEngine();
  const [status, setStatus] = useState<string>(contract.status);
  const [on, setOn] = useState(todayIso());
  const save = useFormSave(["status", "on"]);
  return (
    <WriteFormDialog
      isOpen
      onClose={onClose}
      title="Durumu değiştir"
      description="Kesin kabulü yapılan ya da feshedilen sözleşme değiştirilemez; yeniden açmak için durumunu buradan değiştirin."
      submitLabel="Durumu değiştir"
      isSubmitting={save.isSaving}
      error={save.error}
      onSubmit={async () => {
        if (
          await save.run(
            () =>
              call("contract.status", { contract: contract.id, status, on }),
            on === "" ? [{ field: "on", message: "Tarihi yazın." }] : []
          )
        ) {
          toast.success("Sözleşmenin durumu değişti.");
          onSaved();
        }
      }}
      testId="contract-status-dialog"
    >
      <Field label="Durum" isRequired error={save.fieldError("status")}>
        {(control) => (
          <Select
            {...control}
            label="Durum"
            value={status}
            onChange={setStatus}
            options={[...CONTRACT_STATES]}
          />
        )}
      </Field>
      <Field label="Tarih" isRequired error={save.fieldError("on")}>
        {(control) => (
          <DateField
            {...control}
            value={on}
            onChange={(event) => setOn(event.target.value)}
          />
        )}
      </Field>
    </WriteFormDialog>
  );
};

const day = (value: unknown): string =>
  typeof value === "string" ? formatDay(value) : "";
const text = (value: unknown): string =>
  typeof value === "string" ? value : "";
const percent = (pct2: unknown): string =>
  `%${(Number(pct2) / 100).toLocaleString("tr")}`;

type Names = {
  readonly employer: string | null;
  readonly contractor: string | null;
  readonly parent: string | null;
};

type Fact = readonly [string, string | null];

/** What each panel says of the contract. */
const factsOf = (
  contract: Contract,
  names: Names
): Readonly<Record<Part, readonly Fact[]>> => ({
  parties: [
    ["İdare / işveren", names.employer ?? "Sizin firmanız"],
    ["Yüklenici / taşeron", names.contractor ?? "Sizin firmanız"],
    ["Ana sözleşme", names.parent],
    ["Sözleşme no", text(contract["contract_no"])],
    ["İhale kayıt no (İKN)", text(contract["tender_no"])],
    ["İlan tarihi", day(contract["announced_on"])],
  ],
  dates: [
    ["İhale tarihi", day(contract["tender_date"])],
    ["İmza tarihi", day(contract.signed_on)],
    ["Yer teslimi", day(contract["site_handover_on"])],
    [
      "İşin biteceği gün",
      Number(contract["extension_days"]) === 0
        ? day(contract.due_on)
        : `${day(contract.due_on)} (${String(contract["extension_days"])} gün uzatıldı)`,
    ],
    [
      labelIn(CONTRACT_STATES, contract.status),
      contract.status === "active" ? null : day(contract.status_on),
    ],
  ],
  value: [
    ["Bedel türü", labelIn(CONTRACT_KINDS, contract.kind)],
    ["Sözleşme bedeli (KDV hariç)", moneyText(contract.amount)],
    [
      "Gerçekleşen iş",
      `${moneyText(contract.done_amount)} (${shareText(contract)})`,
    ],
    ["KDV", percent(contract.vat_rate)],
    [
      "Avans",
      contract.advance_amount === 0
        ? null
        : `${moneyText(contract.advance_amount)}, mahsup ${percent(contract["advance_recovery_rate"])}`,
    ],
    [
      "Kesin teminat",
      contract["performance_bond_amount"] === 0
        ? null
        : moneyText(Number(contract["performance_bond_amount"])),
    ],
  ],
  escalation: contract.price_escalation
    ? [
        ["B katsayısı", ratioText(Number(contract["escalation_b"]))],
        ["Temel endeks ayı", text(contract["base_index_month"])],
      ]
    : [["Fiyat farkı", "Yok"]],
  signers: [
    ["Düzenleyen", text(contract["prepared_by"]) || "Yazılmadı"],
    ["Kontrol eden", text(contract["checked_by"]) || "Yazılmadı"],
    ["Onaylayan", text(contract["approved_by"]) || "Yazılmadı"],
  ],
});

const TermPanel = ({
  part,
  facts,
  onEdit,
}: {
  readonly part: Part;
  readonly facts: readonly Fact[];
  /** Opens the panel's dialog; none while the contract is closed. */
  readonly onEdit: ((part: Part) => void) | null;
}): ReactElement => {
  const { title } = PARTS[part];
  return (
    <Panel
      title={title}
      {...(onEdit === null
        ? {}
        : {
            actions: (
              <WriteButton
                type="button"
                variant={UIVariant.SECONDARY}
                size={UISize.SMALL}
                aria-label={`${title}: düzenle`}
                onClick={() => onEdit(part)}
              >
                Düzenle
              </WriteButton>
            ),
          })}
    >
      <Facts items={facts} />
    </Panel>
  );
};

/** Hakedişler: until the program's own first payment, what was paid before it. */
const PaymentsTab = ({
  contract,
  opening,
  isReadOnly,
  onRemoved,
}: {
  readonly contract: Contract;
  readonly opening: Opening | null;
  readonly isReadOnly: boolean;
  readonly onRemoved: () => void;
}): ReactElement => {
  const { call } = useEngine();
  const navigation = useNavigation<Route>();
  const [isAsking, setAsking] = useState(false);
  if (opening === null)
    return (
      <EmptyState
        title="Bu sözleşmede henüz hakediş yok."
        description="İşin önceki hakedişleri program dışında yapıldıysa son hakedişin tutarlarını ve kümülatiflerini girin; sonraki hakediş oradan devam eder."
        {...(isReadOnly || contract.line_count === 0
          ? {}
          : {
              action: (
                <WriteButton
                  type="button"
                  variant={UIVariant.PRIMARY}
                  onClick={() =>
                    navigation.navigate({
                      view: "contract-opening",
                      id: contract.id,
                    })
                  }
                >
                  Önceki hakedişleri gir
                </WriteButton>
              ),
            })}
      />
    );
  return (
    <Panel
      title="Programdan önceki hakedişler"
      {...(isReadOnly
        ? {}
        : {
            actions: (
              <WriteButton
                type="button"
                variant={UIVariant.SECONDARY}
                onClick={() => setAsking(true)}
              >
                Sil ve yeniden gir
              </WriteButton>
            ),
          })}
    >
      <Facts
        items={[
          ["Son hakediş", `${String(opening.no)} no.lu`],
          ["Dönem sonu", formatDay(opening.periodEnd)],
          ["Yapılan iş (A)", moneyText(opening.a)],
          ["Fiyat farkı (B)", moneyText(opening.b)],
          ["Mahsup edilen avans", moneyText(opening.advance)],
        ]}
      />
      {isAsking && (
        <ConfirmDialog
          isOpen
          variant="destructive"
          title="Önceki hakedişler silinsin mi?"
          description="Girdiğiniz kümülatifler silinir; yeniden girebilirsiniz."
          confirmLabel="Sil"
          onClose={() => setAsking(false)}
          onConfirm={() =>
            act(async () => {
              await call("contract.removeOpening", { contract: contract.id });
              toast.success("Önceki hakedişler silindi.");
              onRemoved();
            })
          }
        />
      )}
    </Panel>
  );
};

/** Taşeronlar: the subcontracts under a main contract. */
const SubsTab = ({
  contract,
  subs,
  isReadOnly,
}: {
  readonly contract: string;
  readonly subs: readonly Contract[];
  readonly isReadOnly: boolean;
}): ReactElement => {
  const navigation = useNavigation<Route>();
  return (
    <TableCard
      title="Taşeronlar"
      {...(isReadOnly
        ? {}
        : {
            toolbar: (
              <WriteButton
                type="button"
                variant={UIVariant.SECONDARY}
                size={UISize.SMALL}
                onClick={() =>
                  navigation.navigate({
                    view: "contract-new",
                    parent: contract,
                  })
                }
              >
                Taşeron sözleşmesi aç
              </WriteButton>
            ),
          })}
    >
      <DataTable<Contract>
        label="Taşeronlar"
        rows={[...subs]}
        getRowKey={(row) => row.id}
        onRowActivate={({ id }) =>
          navigation.navigate({ view: "contract", id })
        }
        emptyMessage="Bu işte taşeron sözleşmesi yok."
        columns={[
          { key: "code", label: "No", render: (row) => row.code },
          {
            key: "name",
            label: "İşin adı",
            isAlwaysVisible: true,
            render: (row) => row.name,
          },
          {
            key: "done",
            label: "Gerçekleşen",
            isNumeric: true,
            render: shareText,
          },
          { key: "status", label: "Durum", render: contractBadge },
          {
            key: "amount",
            label: "Bedel",
            isMoney: true,
            isAlwaysVisible: true,
            render: (row) => moneyText(row.amount),
          },
        ]}
      />
    </TableCard>
  );
};

/** What of the lines does not add up to the contract; it is told, never blocked. */
const LinesNotice = ({
  contract,
  weight,
}: {
  readonly contract: Contract;
  readonly weight: number;
}): ReactElement | null => {
  if (contract.line_count === 0) return null;
  if (contract.kind === "lump_sum")
    return weight === WHOLE ? null : (
      <Alert tone="warning" title="Ödeme yüzdelerinin toplamı %100 değil">
        {`Toplam %${qtyText(weight)}. Hakediş hazırlamadan önce %100’e tamamlayın.`}
      </Alert>
    );
  return contract.line_total === contract.amount ? null : (
    <Alert tone="info" title="Kalemlerin toplamı sözleşme bedelinden farklı">
      {`Kalemler ${moneyText(contract.line_total)}, sözleşme bedeli ${moneyText(contract.amount)}.`}
    </Alert>
  );
};

/** A contract: its terms, its lines, its payments, its schedule and its subcontracts. */
const ContractPage = ({
  id,
  tab = "summary",
}: {
  readonly id: string;
  readonly tab?: ContractTab;
}): ReactElement => {
  const { call } = useEngine();
  const navigation = useNavigation<Route>();
  const land = useLanding();
  const [round, setRound] = useState(0);
  // The sheet is drawn anew only when its rows changed outside it: its cursor stays otherwise.
  const [drawn, setDrawn] = useState(0);
  const [dialog, setDialog] = useState<Part | "remove" | "status" | null>(null);
  const load = useLoad(async () => {
    const name = async (
      channel: string,
      record: string | null
    ): Promise<string | null> =>
      record === null
        ? null
        : (await call<{ name: string }>(`${channel}:get`, record)).name;
    const [contract, lines, terms, opening, subs] = await Promise.all([
      call<Contract>("contract.contract:get", id),
      call<readonly ContractLine[]>("contract.sheet", { contract: id }),
      call<Terms>("contract.terms", { contract: id }),
      call<Opening | null>("contract.opening", { contract: id }),
      call<Page<Contract>>("contract.contract:list", {
        filters: { parent: [id] },
        limit: LIST_LIMIT,
      }),
    ]);
    const [employer, contractor, parent] = await Promise.all([
      name("party.account", contract.employer),
      name("party.account", contract.contractor),
      name("contract.contract", contract.parent),
    ]);
    return {
      contract,
      lines,
      terms,
      opening,
      subs: subs.rows,
      names: { employer, contractor, parent },
      drawn,
    };
  }, [id, round]);
  const recount = (): void => setRound((value) => value + 1);
  const reload = (): void => {
    setDrawn((value) => value + 1);
    recount();
  };
  const close = (): void => setDialog(null);
  const saved = (): void => {
    close();
    reload();
  };
  const data = load.data?.contract.id === id ? load.data : null;
  const contract = data?.contract;
  const isOpen =
    contract?.status === "active" ||
    contract?.status === "provisional_accepted";
  const facts = data === null ? null : factsOf(data.contract, data.names);
  const panel = (part: Part): ReactElement => (
    <TermPanel
      part={part}
      facts={facts?.[part] ?? []}
      onEdit={isOpen ? setDialog : null}
    />
  );
  const remove = (): Promise<void> =>
    act(async () => {
      const gone = await call<{ id: string; version: number }>(
        "contract.contract:remove",
        { id, version: (contract as Contract).version }
      );
      toast.success("Sözleşme silindi.", {
        action: {
          label: "Geri al",
          onClick: () =>
            void act(async () => {
              await call("contract.contract:restore", {
                id: gone.id,
                version: gone.version,
              });
              navigation.navigate({ view: "contract", id });
            }),
        },
      });
      land({ view: "contracts" });
    });
  return (
    <>
      <RecordPage
        title={contract?.name ?? "Sözleşme"}
        {...(contract === undefined
          ? {}
          : {
              reference: contract.code,
              status: contractState(contract),
              meta: [
                contract.code,
                labelIn(CONTRACT_ROLES, contract.role),
                `${moneyText(contract.amount)} (KDV hariç)`,
                ...(contract.due_on === null
                  ? []
                  : [`bitiş ${formatDay(contract.due_on)}`]),
              ].join(" · "),
            })}
        back={{
          label: "Sözleşmeler",
          onClick: () => navigation.navigate({ view: "contracts" }),
        }}
        actions={[
          {
            id: "status",
            label: "Durumu değiştir",
            isWrite: true,
            onSelect: () => setDialog("status"),
          },
          {
            id: "remove",
            label: "Sil",
            isWrite: true,
            isDanger: true,
            onSelect: () => setDialog("remove"),
          },
        ]}
        isLoading={load.isLoading && data === null}
        error={load.error}
        onRetry={load.reload}
        activeTabId={tab}
        onTabChange={(next) =>
          navigation.replace({ view: "contract", id, tab: next as ContractTab })
        }
        testId="contract"
        tabs={[
          {
            id: "summary",
            label: "Özet",
            frame: "cards",
            content: data !== null && (
              <>
                {panel("parties")}
                {panel("value")}
                {panel("dates")}
                <DeductionsCard
                  contract={data.contract}
                  template={data.terms.template}
                  isReadOnly={!isOpen}
                />
                {panel("escalation")}
                {data.contract.price_escalation && (
                  <CoefficientsCard
                    contract={id}
                    coefficients={data.terms.coefficients}
                    isReadOnly={!isOpen}
                    onSaved={recount}
                  />
                )}
                {panel("signers")}
              </>
            ),
          },
          {
            id: "lines",
            label: "Kalemler",
            frame: "cards",
            content: data !== null && (
              <>
                <LinesNotice
                  contract={data.contract}
                  weight={data.terms.weight}
                />
                <ContractSheet
                  key={`${id}-${String(data.drawn)}`}
                  contract={data.contract}
                  lines={data.lines}
                  isReadOnly={!isOpen}
                  onChanged={recount}
                  onReplaced={reload}
                />
              </>
            ),
          },
          {
            id: "measurements",
            label: "Ataşmanlar",
            frame: "cards",
            content: data !== null && (
              <MeasurementsTab contract={data.contract} isReadOnly={!isOpen} />
            ),
          },
          {
            id: "ledger",
            label: "Yeşil defter",
            frame: "cards",
            content: data !== null && <LedgerTab contract={data.contract} />,
          },
          {
            id: "payments",
            label: "Hakedişler",
            frame: "cards",
            content: data !== null && (
              <PaymentsTab
                contract={data.contract}
                opening={data.opening}
                isReadOnly={!isOpen}
                onRemoved={reload}
              />
            ),
          },
          {
            id: "schedule",
            label: "İş programı",
            frame: "cards",
            content: data !== null && (
              <ScheduleTab
                contract={data.contract}
                schedule={data.terms.schedule}
                isReadOnly={!isOpen}
                onSaved={recount}
              />
            ),
          },
          ...(contract?.role === "subcontract"
            ? []
            : [
                {
                  id: "subs",
                  label: "Taşeronlar",
                  ...(data === null ? {} : { count: data.subs.length }),
                  frame: "cards" as const,
                  content: data !== null && (
                    <SubsTab
                      contract={id}
                      subs={data.subs}
                      isReadOnly={!isOpen}
                    />
                  ),
                },
              ]),
        ]}
      />
      {dialog !== null &&
        dialog !== "status" &&
        dialog !== "remove" &&
        contract !== undefined && (
          <ProgramRecordDialog
            record="contract"
            row={contract}
            fields={PARTS[dialog].fields}
            title={PARTS[dialog].title}
            onClose={close}
            onSaved={saved}
          />
        )}
      {dialog === "status" && contract !== undefined && (
        <StatusDialog contract={contract} onClose={close} onSaved={saved} />
      )}
      {dialog === "remove" && contract !== undefined && (
        <ConfirmDialog
          isOpen
          variant="destructive"
          title={`${contract.code} silinsin mi?`}
          description="Kalemleri ve kesintileri de silinir. Sildikten hemen sonra çıkan iletiden geri alabilirsiniz."
          confirmLabel="Sil"
          onClose={close}
          onConfirm={remove}
        />
      )}
    </>
  );
};

export { ContractPage };
