import { todayIso } from "@handijitcom/app-kit";
import {
  ProgramRecordDialog,
  readAll,
  useEngine,
  useLoad,
} from "@handijitcom/app-kit/program-react";
import type { Load } from "@handijitcom/app-kit/program-react";
import {
  NewRecordPage,
  useNavigation,
  WriteButton,
} from "@handijitcom/app-kit/react";
import type { FormValues } from "@handijitcom/app-kit/records";
import {
  CONTRACT,
  CONTRACT_KINDS,
  DEDUCTION_TEMPLATES,
  templateFor,
} from "@handijitcom/engine-project-and-records";
import {
  Checkbox,
  Field,
  Select,
  toast,
  UISize,
  UIVariant,
} from "@handijitcom/ui";
import type { ReactElement } from "react";
import { useState } from "react";

import { labelIn, moneyText, refusedFields, useLanding } from "../kit";
import type { FormShape } from "../parts/record-fields";
import { useFields } from "../parts/record-fields";
import type { Route } from "../routes";
import { FIRM_FIELDS } from "./ContractsPage";
import type { Estimate } from "./EstimatesPage";

/** Where the lines come from: a draft estimate by its id, the bid schedule's file, or later. */
type Source = "file" | "later" | (string & {});

const ContractForm = ({
  initial,
  estimate,
  estimates,
  reads,
}: {
  readonly initial: FormValues;
  readonly estimate: string | undefined;
  readonly estimates: readonly Estimate[];
  readonly reads: readonly Load<unknown>[];
}): ReactElement => {
  const { call } = useEngine();
  const navigation = useNavigation<Route>();
  const land = useLanding();
  const form = useFields(CONTRACT as FormShape, initial);
  const { values } = form;
  const [wanted, setSource] = useState<Source>(estimate ?? "later");
  const [isApplied, setApplied] = useState(true);
  const [isAddingFirm, setAddingFirm] = useState(false);
  const isSub = values["role"] === "subcontract";
  const isPublic = values["is_public"] === true;
  const isEscalated = values["price_escalation"] === true;
  const chosen = estimates.find(({ id }) => id === wanted);
  // An estimate that is not on the list (no lines, no draft any more) brings none: it is said so.
  const source = chosen === undefined && wanted !== "file" ? "later" : wanted;
  const template = templateFor({
    is_public: isPublic,
    announced_on: (values["announced_on"] ?? null) as string | null,
  });
  /** What the contract cannot be opened without; the announcement's day chooses the deductions. */
  const job = ["name", ...(isSub ? ["parent", "contractor"] : ["employer"])];
  const terms = [
    "signed_on",
    "amount",
    "is_public",
    ...(isPublic ? ["announced_on"] : []),
  ];
  const others = [
    "role",
    // The other side is the user's own company when it is left empty.
    isSub ? "employer" : "contractor",
    "contract_no",
    ...(isPublic ? ["tender_no", "tender_date"] : []),
    "kind",
    "site_handover_on",
    "end_on",
    "vat_rate",
    "performance_bond_amount",
    "advance_amount",
    ...(Number(values["advance_amount"] ?? 0) > 0
      ? ["advance_recovery_rate"]
      : []),
    "price_escalation",
    ...(isEscalated ? ["escalation_b", "base_index_month"] : []),
  ];

  const save = async (): Promise<void> => {
    let made: { id: string; code: string };
    try {
      made = await call("contract.open", {
        contract: { ...form.toSave(), ...(isSub ? {} : { parent: null }) },
        ...(chosen === undefined ? {} : { estimate: chosen.id }),
        ...(isApplied ? { template } : {}),
      });
    } catch (cause) {
      form.refuse(refusedFields(cause));
      throw cause;
    }
    toast.success(`${made.code} açıldı.`);
    land(
      source === "file"
        ? { view: "contract-import", id: made.id }
        : { view: "contract", id: made.id, tab: "lines" },
      "replace"
    );
  };

  return (
    <>
      <NewRecordPage
        title={isSub ? "Yeni taşeron sözleşmesi" : "Yeni sözleşme"}
        saveLabel="Sözleşmeyi aç"
        isDirty={form.isDirty}
        validate={() => form.check([...job, ...terms, ...others])}
        onSave={save}
        reads={reads}
        onCancel={() => navigation.navigate({ view: "contracts" })}
        testId="contract-new"
        summary={[
          labelIn(CONTRACT_KINDS, String(values["kind"])),
          isApplied
            ? `kesintiler: ${labelIn(DEDUCTION_TEMPLATES, template)}`
            : "kesintisiz",
          isEscalated ? "fiyat farkı var" : "fiyat farkı yok",
        ].join(" · ")}
        moreLabel="Diğer koşullar"
        hasMoreProblem={form.hasProblem(others)}
        more={
          <div className="construction-stack">
            {form.draw(others)}
            <Checkbox
              label={`Kesintileri şablondan al: ${labelIn(DEDUCTION_TEMPLATES, template)}`}
              hint="Oranlar öneridir; ilk hakedişi onaylarken bir kez sorulur."
              checked={isApplied}
              onChange={(event) => setApplied(event.target.checked)}
            />
          </div>
        }
      >
        <div className="construction-stack">
          {form.draw(job)}
          <span className="construction-row-actions">
            <WriteButton
              type="button"
              variant={UIVariant.SECONDARY}
              size={UISize.SMALL}
              onClick={() => setAddingFirm(true)}
            >
              Yeni firma
            </WriteButton>
          </span>
          {form.draw(terms)}
          <Field
            label="Kalemler nereden gelsin"
            hint={
              chosen === undefined
                ? "Keşif seçerseniz pozları ve miktarları sözleşmeye yazılır."
                : `Keşfin toplamı ${moneyText(chosen.total)}; fiyatları sözleşmede değiştirebilirsiniz.`
            }
          >
            {(control) => (
              <Select
                {...control}
                label="Kalemler nereden gelsin"
                value={source}
                onChange={setSource}
                options={[
                  { value: "later", label: "Sözleşmede kendim yazacağım" },
                  {
                    value: "file",
                    label: "Teklif cetvelinin Excel dosyasından",
                  },
                  ...estimates.map(({ id, name, reference }) => ({
                    value: id,
                    label: `Keşif: ${reference} ${name}`,
                  })),
                ]}
              />
            )}
          </Field>
        </div>
      </NewRecordPage>
      {isAddingFirm && (
        <ProgramRecordDialog
          record="firm"
          fields={FIRM_FIELDS}
          initial={{ kind: isSub ? "subcontractor" : "administration" }}
          title="Yeni firma"
          onClose={() => setAddingFirm(false)}
          onSaved={({ id }) => {
            form.set(isSub ? "contractor" : "employer", id);
            setAddingFirm(false);
          }}
        />
      )}
    </>
  );
};

/** Yeni sözleşme: what a contract cannot be without on one screen, its other terms closed under it. */
const ContractNewPage = ({
  parent,
  estimate,
}: {
  readonly parent?: string;
  readonly estimate?: string;
}): ReactElement => {
  const { call } = useEngine();
  const load = useLoad(async () => {
    const rows = await readAll<Estimate>(call, "estimate.estimate:list", {
      filters: { status: ["draft"] },
    });
    const from = rows.find(({ id }) => id === estimate);
    return {
      estimates: rows.filter(({ line_count }) => line_count > 0),
      initial: {
        signed_on: todayIso(),
        ...(parent === undefined ? {} : { role: "subcontract", parent }),
        ...(from === undefined
          ? {}
          : {
              name: from.name,
              ...(from.total > 0 ? { amount: from.total } : {}),
            }),
      },
    };
  }, [parent, estimate]);
  return load.data === null ? (
    <NewRecordPage
      title="Yeni sözleşme"
      saveLabel="Sözleşmeyi aç"
      onSave={() => undefined}
      isLoading={load.isLoading}
      error={load.error}
      onRetry={load.reload}
      reads={[load]}
      testId="contract-new"
    >
      {null}
    </NewRecordPage>
  ) : (
    <ContractForm {...load.data} estimate={estimate} reads={[load]} />
  );
};

export { ContractNewPage };
