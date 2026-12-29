import { useEngine, useLoad } from "@handijitcom/app-kit/program-react";
import {
  RecordPage,
  useNavigation,
  useReadOnly,
  useShellNavigate,
  useTabTitle,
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

import { act, labelIn, moneyText, rateText, useLanding } from "../kit";
import { Papers } from "../parts/papers";
import type { Paper } from "../parts/papers";
import { PaymentDialog } from "../parts/payment-dialog";
import type { ChangePayment } from "../parts/payment-given";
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
import { moneyFacts, PaymentMoney } from "./PaymentMoney";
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

/** Whether a contract's payments are still written. */
const isRunning = ({ status }: Contract): boolean =>
  status === "active" || status === "provisional_accepted";

/** What of a payment is printed; its report in the form the rules say. */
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
  const openFromNotice = useShellNavigate<Route>();
  const land = useLanding();
  const [round, setRound] = useState(0);
  const isReadOnly = useReadOnly() !== null;
  const [dialog, setDialog] = useState<
    "approve" | "edit" | "indices" | "remove" | "unapprove" | null
  >(null);
  const load = useLoad(async () => {
    const shown = await call<PaymentSheet>("payment.sheet", { id });
    const contract = await call<Contract>(
      "contract.contract:get",
      shown.payment.contract
    );
    // A measurement, an index or a term changed since: the lists are to say what the page does.
    const sheet =
      shown.is_stale && !isReadOnly && isRunning(contract)
        ? await call<PaymentSheet>("payment.refresh", { id })
        : shown;
    const key = FORM_KEYS[sheet.payment.contract_role];
    const settings = await call<
      Readonly<Record<string, { readonly value: unknown }>>
    >("core.settings.get", { keys: [key] });
    return { sheet, contract, form: String(settings[key]?.value) };
  }, [id, round, isReadOnly]);
  const reload = (): void => setRound((value) => value + 1);
  // The answer of a change stands in for the sheet it was made on, until the page is read again.
  const [answer, setAnswer] = useState<{
    readonly sheet: PaymentSheet;
    readonly over: typeof load.data;
  } | null>(null);
  const { contract, form } = load.data ?? {};
  const sheet =
    answer !== null && answer.over === load.data
      ? answer.sheet
      : load.data?.sheet;
  const payment = sheet?.payment;
  useTabTitle(
    payment === undefined
      ? null
      : `${payment.contract_name} · ${String(payment.no)}. hakediş`
  );
  const isContractOpen = contract !== undefined && isRunning(contract);
  const isOpen =
    payment !== undefined && payment.status !== "approved" && isContractOpen;
  const isStopped = (sheet?.checks ?? []).some(
    ({ level }) => level === "error"
  );
  const unconfirmed = sheet?.unconfirmed ?? [];
  /** What the approval asks to look at; the rates have their own question. */
  const warnings = (sheet?.checks ?? []).filter(
    ({ code, level }) => level === "warning" && code !== "deductions"
  );
  const change: ChangePayment | null = isOpen
    ? async (said) => {
        const next = await call<PaymentSheet>("payment.calculate", {
          id,
          ...said,
        });
        setAnswer({ sheet: next, over: load.data });
      }
    : null;
  const report = (): Promise<void> =>
    print({ output: form as string, record: id });
  const approve = (): Promise<void> =>
    act(async () => {
      try {
        await call("payment.approve", {
          id,
          payable: sheet?.totals.payable,
          isDeductionsConfirmed: unconfirmed.length > 0,
        });
      } finally {
        reload();
      }
      setDialog(null);
      toast.success("Hakediş onaylandı.");
      void report();
    });
  const takeBack = (): Promise<void> =>
    act(async () => {
      await call("payment.approve.reverse", { id });
      setDialog(null);
      toast.success("Onay geri alındı; hakedişi düzeltip yeniden onaylayın.");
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
              openFromNotice({ view: "payment", id });
            }),
        },
      });
      land({ view: "payments" }, "replace");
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
  return (
    <>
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
                ...moneyFacts(payment),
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
                  nextStep: {
                    label: "Onayla ve yazdır",
                    isWrite: true,
                    ...(isStopped
                      ? {
                          isDisabled: true,
                          disabledReason:
                            "Önce kontrol listesindeki eksikleri tamamlayın.",
                        }
                      : {}),
                    onClick: () => setDialog("approve"),
                  },
                })}
        actions={
          payment === undefined
            ? []
            : [
                ...(payment.status === "approved" || isStopped
                  ? []
                  : [
                      {
                        id: "print",
                        label: "Taslağı yazdır",
                        onSelect: report,
                      },
                    ]),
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
                ...(payment.status === "approved" &&
                !payment.is_opening &&
                isContractOpen
                  ? [
                      {
                        id: "unapprove",
                        label: "Onayı geri al",
                        isWrite: true,
                        onSelect: () => setDialog("unapprove"),
                      },
                    ]
                  : []),
                ...(isOpen
                  ? [
                      {
                        id: "edit",
                        label: "Dönemi değiştir",
                        isWrite: true,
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
                {payment?.status !== "approved" && (
                  <ChecksPanel checks={sheet.checks} actionOf={actionOf} />
                )}
                {(sheet.payment.status === "approved" ||
                  sheet.payment.received > 0) && (
                  <PaymentMoney payment={sheet.payment} onChanged={reload} />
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
                  content: sheet !== undefined && (
                    <EscalationCard
                      rows={sheet.escalation}
                      missing={sheet.missing}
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
            content: sheet !== undefined && (
              <PaymentDeductions sheet={sheet} onChange={change} />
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
              (isStopped ? (
                <Alert
                  tone="info"
                  title="Belgeler, eksikler tamamlanınca basılır"
                >
                  Kontrol listesinde “Düzeltin” yazan satırları tamamlayın;
                  onaylanana kadar belgelerin üstünde “Taslak” yazar.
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
          description={`Ödenecek ${moneyText(sheet.totals.payable)}. Onaylanan hakediş değişmez; yanlışsa sonraki hakedişi açmadan “Onayı geri al” deyin. ${
            payment?.is_objected === true
              ? "Rapora ihtirazi kayıt cümlesi girer."
              : "İtirazınız varsa önce İtirazlar sekmesinde yazın; ihtirazi kayıt cümlesi onaydan sonra rapora girmez."
          }`}
          confirmLabel="Onayla ve yazdır"
          onClose={() => setDialog(null)}
          onConfirm={approve}
        >
          {warnings.length > 0 && (
            <Alert tone="warning" title="Onaylamadan bakın">
              <ul>
                {warnings.map(({ code, text }) => (
                  <li key={`${code}-${text}`}>{text}</li>
                ))}
              </ul>
            </Alert>
          )}
          {unconfirmed.length > 0 && (
            <Alert
              tone="warning"
              title="Kesinti oranları ilk kez kullanılıyor, sözleşmenizle karşılaştırın"
            >
              {`${unconfirmed
                .map(({ label, rate }) => `${label}: ${rateText(rate)}`)
                .join("; ")}. Bu soru, oran değişmedikçe bir daha sorulmaz.`}
            </Alert>
          )}
        </ConfirmDialog>
      )}
      {dialog === "unapprove" && payment !== undefined && (
        <ConfirmDialog
          isOpen
          title={`${String(payment.no)}. hakedişin onayı geri alınsın mı?`}
          description="Hakediş yeniden hesaplanır ve düzeltilebilir; içindeki ataşmanlar iade edilebilir. Karşı tarafa verdiğiniz basılı rapor varsa yenisini verin."
          confirmLabel="Onayı geri al"
          onClose={() => setDialog(null)}
          onConfirm={takeBack}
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
