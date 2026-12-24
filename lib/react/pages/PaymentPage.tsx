import {
  sayError,
  useEngine,
  useLoad,
} from "@handijitcom/app-kit/program-react";
import {
  LeaveQuestion,
  RecordPage,
  useNavigation,
} from "@handijitcom/app-kit/react";
import {
  paymentPaperName,
  PAYMENT_KINDS,
  PAYMENT_STATE_TONES,
  PAYMENT_STATES,
} from "@handijitcom/engine-project-and-records";
import type {
  PaymentCheck,
  PaymentRow,
  PaymentSheet,
} from "@handijitcom/engine-project-and-records";
import { Alert, ConfirmDialog, toast } from "@handijitcom/ui";
import type { ReactElement } from "react";
import { useState } from "react";

import { act, labelIn, moneyText, useLanding } from "../kit";
import { Papers } from "../parts/papers";
import type { Paper } from "../parts/papers";
import { PaymentDialog } from "../parts/payment-dialog";
import { givenIn } from "../parts/payment-given";
import type { Given } from "../parts/payment-given";
import type { ContractTab, PaymentTab, Route } from "../routes";
import type { Contract } from "./ContractsPage";
import {
  ChecksPanel,
  EscalationCard,
  IndicesDialog,
  LinesCard,
  ObjectionsCard,
  PaymentDeductions,
  TotalsPanel,
} from "./PaymentParts";
import { FORM_KEYS, periodText } from "./PaymentsPage";

/** Which tab of the contract a check is put right on. */
const FIXES: Readonly<
  Record<string, { readonly label: string; readonly tab: ContractTab }>
> = {
  lines: { label: "Kalemleri aç", tab: "lines" },
  weights: { label: "Kalemleri aç", tab: "lines" },
  overLines: { label: "Yeşil defteri aç", tab: "ledger" },
  minusLines: { label: "Ataşmanları aç", tab: "measurements" },
  deductions: { label: "Oranlara bak", tab: "summary" },
  noDeductions: { label: "Kesintileri aç", tab: "summary" },
  coefficients: { label: "Katsayıları aç", tab: "summary" },
  measurements: { label: "Ataşmanları aç", tab: "measurements" },
  schedule: { label: "İş programını aç", tab: "schedule" },
  subOver: { label: "Karşılaştırmayı aç", tab: "subs" },
};

/** What of a calculated payment is printed; its report in the form the rules say. */
const papersOf = (
  form: string,
  role: PaymentRow["contract_role"],
  {
    hasEscalation,
    isFinal,
  }: Readonly<Record<"hasEscalation" | "isFinal", boolean>>
): readonly Paper[] => {
  const paper = (output: string, about: string, hasExcel = false): Paper => ({
    key: output,
    name: paymentPaperName(output, role),
    about,
    output,
    hasExcel,
  });
  return [
    paper(form, "Kapak, tutarların özeti ve kesintiler; imzalanan belge."),
    paper(
      "work-done-list",
      "Kalem kalem önceki, bu dönem ve toplam; miktar ve tutar.",
      true
    ),
    paper("summary", "İş gruplarının toplamı."),
    ...(hasEscalation
      ? [paper("escalation", "Her ayın endeksleri, Pn’i ve farkı.")]
      : []),
    ...(isFinal
      ? [
          paper(
            "final-account",
            "Her kalemde sözleşme, yapılan ve farkı; miktar ve tutar.",
            true
          ),
        ]
      : []),
  ];
};

/** A payment: its amounts, what stands in its way, and its way to the approval and the papers. */
const PaymentPage = ({
  id,
  tab = "summary",
}: {
  readonly id: string;
  readonly tab?: PaymentTab;
}): ReactElement => {
  const { call, print } = useEngine();
  const navigation = useNavigation<Route>();
  const land = useLanding();
  const [round, setRound] = useState(0);
  // What is changed on the page and not worked into the payment yet: the page shows it applied.
  const [typed, setTyped] = useState<Given | null>(null);
  const [isBusy, setBusy] = useState(false);
  const [dialog, setDialog] = useState<
    "approve" | "edit" | "indices" | "remove" | null
  >(null);
  const load = useLoad(async () => {
    const sheet = await call<PaymentSheet>("payment.sheet", {
      id,
      ...(typed === null ? {} : { given: typed }),
    });
    const contract = await call<Contract>(
      "contract.contract:get",
      sheet.payment.contract
    );
    const key = FORM_KEYS[sheet.payment.contract_role];
    const settings = await call<
      Readonly<Record<string, { readonly value: unknown }>>
    >("core.settings.get", { keys: [key] });
    return { sheet, contract, form: String(settings[key]?.value) };
  }, [id, round, typed]);
  const reload = (): void => setRound((value) => value + 1);
  const { contract, form, sheet } = load.data ?? {};
  const payment = sheet?.payment;
  const isContractOpen =
    contract?.status === "active" ||
    contract?.status === "provisional_accepted";
  const isOpen =
    payment !== undefined && payment.status !== "approved" && isContractOpen;
  const isDirty = typed !== null;
  const errors = (sheet?.checks ?? []).filter(({ level }) => level === "error");
  const isReady =
    payment?.status === "calculated" && !isDirty && errors.length === 0;
  const given = sheet === undefined ? null : (typed ?? givenIn(sheet));
  const change = isOpen ? setTyped : null;

  const calculate = async (): Promise<void> => {
    setBusy(true);
    try {
      // The months' work goes with what is measured now; the page's may be older.
      const now = await call<PaymentSheet>("payment.sheet", { id, given });
      await call("payment.calculate", { id, ...givenIn(now) });
      setTyped(null);
      toast.success("Hakediş hesaplandı.");
    } catch (cause) {
      toast.error(sayError(cause));
    } finally {
      setBusy(false);
      reload();
    }
  };
  const approve = (): Promise<void> =>
    act(async () => {
      await call("payment.approve", { id });
      setDialog(null);
      toast.success("Hakediş onaylandı.");
      reload();
    });
  const remove = (): Promise<void> =>
    act(async () => {
      const gone = await call<{ id: string; version: number }>(
        "payment.payment:remove",
        { id, version: payment?.version }
      );
      toast.success("Hakediş silindi.", {
        action: {
          label: "Geri al",
          onClick: () =>
            void act(async () => {
              await call("payment.payment:restore", {
                id: gone.id,
                version: gone.version,
              });
              navigation.navigate({ view: "payment", id });
            }),
        },
      });
      setTyped(null);
      land({ view: "payments" });
    });
  const openTab = (next: PaymentTab): void =>
    navigation.replace({ view: "payment", id, tab: next });
  const actionOf = ({
    code,
  }: PaymentCheck): {
    readonly label: string;
    readonly onClick: () => void;
  } | null => {
    if (!isOpen) return null;
    if (code === "indices")
      return { label: "Endeksleri yaz", onClick: () => setDialog("indices") };
    const fix = FIXES[code];
    return fix === undefined
      ? null
      : {
          label: fix.label,
          onClick: () =>
            navigation.navigate({
              view: "contract",
              // The subcontracts stand together on their main contract.
              id:
                code === "subOver"
                  ? (contract?.parent as string)
                  : payment.contract,
              tab: fix.tab,
            }),
        };
  };
  const report = (): void => void print({ output: form as string, record: id });
  return (
    <>
      <LeaveQuestion isDirty={isDirty && !isBusy} />
      <RecordPage
        title={payment?.contract_name ?? "Hakediş"}
        {...(payment === undefined
          ? {}
          : {
              reference: `${payment.contract_code} hakediş ${String(payment.no)}`,
              status: {
                label: labelIn(PAYMENT_STATES, payment.status),
                tone: PAYMENT_STATE_TONES[payment.status],
              },
              meta: [
                `${String(payment.no)}. ${
                  payment.is_last_interim
                    ? "son ara hakediş"
                    : labelIn(PAYMENT_KINDS, payment.kind).toLocaleLowerCase(
                        "tr"
                      )
                }`,
                periodText(payment),
                `ödenecek ${moneyText(sheet?.totals.payable ?? 0)}`,
                ...(payment.is_objected ? ["itiraz sonuç bekliyor"] : []),
              ].join(" · "),
            })}
        back={{
          label: "Hakedişler",
          onClick: () => navigation.navigate({ view: "payments" }),
        }}
        {...(payment === undefined
          ? {}
          : payment.status === "approved"
            ? { nextStep: { label: "Raporu yazdır", onClick: report } }
            : !isOpen
              ? {}
              : {
                  nextStep: isReady
                    ? {
                        label: "Onayla",
                        isWrite: true,
                        onClick: () => setDialog("approve"),
                      }
                    : {
                        label:
                          payment.status === "draft"
                            ? "Hesapla"
                            : "Yeniden hesapla",
                        isWrite: true,
                        isLoading: isBusy,
                        onClick: () => void calculate(),
                      },
                })}
        actions={
          payment === undefined
            ? []
            : [
                ...(payment.status === "calculated"
                  ? [
                      {
                        id: "print",
                        label: "Taslağı yazdır",
                        ...(isReady
                          ? {}
                          : {
                              isDisabled: true,
                              disabledReason: "Önce yeniden hesaplayın.",
                            }),
                        onSelect: report,
                      },
                    ]
                  : []),
                {
                  id: "contract",
                  label: "Sözleşmeyi aç",
                  onSelect: () =>
                    navigation.navigate({
                      view: "contract",
                      id: payment.contract,
                      tab: "payments",
                    }),
                },
                ...(isOpen
                  ? [
                      {
                        id: "edit",
                        label: "Dönemi değiştir",
                        isWrite: true,
                        ...(isDirty
                          ? {
                              isDisabled: true,
                              disabledReason: "Önce hesaplayın.",
                            }
                          : {}),
                        onSelect: () => setDialog("edit"),
                      },
                      {
                        id: "remove",
                        label: "Sil",
                        isWrite: true,
                        isDanger: true,
                        onSelect: () => setDialog("remove"),
                      },
                    ]
                  : []),
              ]
        }
        isLoading={load.isLoading && load.data === null}
        error={load.error}
        onRetry={load.reload}
        activeTabId={tab}
        onTabChange={(next) => openTab(next as PaymentTab)}
        testId="payment"
        tabs={[
          {
            id: "summary",
            label: "Özet",
            frame: "cards",
            content: sheet !== undefined && (
              <>
                {isDirty && (
                  <Alert tone="info" title="Değişiklikler kaydedilmedi">
                    Tutarlar değişikliklerinizle gösteriliyor; kaydetmek için
                    hesaplayın.
                  </Alert>
                )}
                {payment?.status !== "approved" && (
                  <ChecksPanel checks={sheet.checks} actionOf={actionOf} />
                )}
                <TotalsPanel totals={sheet.totals} />
              </>
            ),
          },
          {
            id: "lines",
            label: "Yapılan işler",
            frame: "cards",
            content: sheet !== undefined && <LinesCard lines={sheet.lines} />,
          },
          ...(contract?.price_escalation === true
            ? [
                {
                  id: "escalation",
                  label: "Fiyat farkı",
                  frame: "cards" as const,
                  content: sheet !== undefined && given !== null && (
                    <EscalationCard
                      rows={sheet.escalation}
                      missing={sheet.missing}
                      given={given}
                      onChange={change}
                      onIndices={() => setDialog("indices")}
                    />
                  ),
                },
              ]
            : []),
          {
            id: "deductions",
            label: "Kesintiler",
            frame: "cards",
            content: sheet !== undefined && given !== null && (
              <PaymentDeductions
                sheet={sheet}
                given={given}
                onChange={change}
              />
            ),
          },
          {
            id: "objections",
            label: "İtirazlar",
            frame: "cards",
            content: payment !== undefined && (
              <ObjectionsCard
                payment={id}
                status={payment.status}
                role={payment.contract_role}
                isReadOnly={!isContractOpen}
                onChanged={reload}
              />
            ),
          },
          {
            id: "papers",
            label: "Belgeler",
            frame: "cards",
            content:
              payment !== undefined &&
              (payment.status === "draft" || (isOpen && !isReady) ? (
                <Alert
                  tone="info"
                  title="Belgeler, hakediş hesaplanınca basılır"
                >
                  Hakedişi hesaplayın; onaylanana kadar belgelerin üstünde
                  “Taslak” yazar.
                </Alert>
              ) : (
                <Papers
                  papers={papersOf(form as string, payment.contract_role, {
                    hasEscalation: contract?.price_escalation === true,
                    isFinal: payment.kind === "final",
                  })}
                  record={id}
                />
              )),
          },
        ]}
      />
      {dialog === "indices" && sheet !== undefined && (
        <IndicesDialog
          missing={sheet.missing}
          onClose={() => {
            setDialog(null);
            reload();
          }}
          onSaved={() => {
            setDialog(null);
            toast.success("Endeksler kaydedildi.");
            reload();
          }}
        />
      )}
      {dialog === "edit" && payment !== undefined && (
        <PaymentDialog
          row={payment}
          onClose={() => setDialog(null)}
          onSaved={() => {
            setDialog(null);
            reload();
          }}
        />
      )}
      {dialog === "approve" && sheet !== undefined && (
        <ConfirmDialog
          isOpen
          title={`${String(sheet.payment.no)}. hakediş onaylansın mı?`}
          description={`Ödenecek ${moneyText(sheet.totals.payable)}. Onaylanan hakediş değiştirilemez, onayı geri alınamaz. ${
            payment?.is_objected === true
              ? "Rapora ihtirazi kayıt cümlesi girer."
              : "İtirazınız varsa önce İtirazlar sekmesinde yazın; ihtirazi kayıt cümlesi onaydan sonra rapora girmez."
          }`}
          confirmLabel="Onayla"
          onClose={() => setDialog(null)}
          onConfirm={approve}
        />
      )}
      {dialog === "remove" && payment !== undefined && (
        <ConfirmDialog
          isOpen
          variant="destructive"
          title={`${String(payment.no)}. hakediş silinsin mi?`}
          description="Ataşmanlar kalır. Sildikten hemen sonra çıkan iletiden geri alabilirsiniz."
          confirmLabel="Sil"
          onClose={() => setDialog(null)}
          onConfirm={remove}
        />
      )}
    </>
  );
};

export { PaymentPage };
