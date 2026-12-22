import { todayIso } from "@handijitcom/app-kit";
import {
  ProgramRecordDialog,
  sayError,
  useEngine,
  useLoad,
} from "@handijitcom/app-kit/program-react";
import { useNavigation, Wizard, WriteButton } from "@handijitcom/app-kit/react";
import type { FormValues } from "@handijitcom/app-kit/records";
import {
  CONTRACT,
  CONTRACT_KINDS,
  CONTRACT_ROLES,
  DEDUCTION_TEMPLATES,
  templateFor,
} from "@handijitcom/engine-project-and-records";
import {
  Checkbox,
  Field,
  Select,
  toast,
  TotalsList,
  UISize,
  UIVariant,
} from "@handijitcom/ui";
import type { ReactElement } from "react";
import { useState } from "react";

import {
  labelIn,
  LIST_LIMIT,
  moneyText,
  refusedFields,
  useLanding,
} from "../kit";
import type { Page } from "../kit";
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
}: {
  readonly initial: FormValues;
  readonly estimate: string | undefined;
  readonly estimates: readonly Estimate[];
}): ReactElement => {
  const { call } = useEngine();
  const navigation = useNavigation<Route>();
  const land = useLanding();
  const form = useFields(CONTRACT as FormShape, initial);
  const { values } = form;
  const [index, setIndex] = useState(0);
  const [source, setSource] = useState<Source>(estimate ?? "later");
  const [isApplied, setApplied] = useState(true);
  const [isAddingFirm, setAddingFirm] = useState(false);
  const isSub = values["role"] === "subcontract";
  const isPublic = values["is_public"] === true;
  const isEscalated = values["price_escalation"] === true;
  const chosen = estimates.find(({ id }) => id === source);
  const template = templateFor({
    is_public: isPublic,
    announced_on: (values["announced_on"] ?? null) as string | null,
  });
  const parties = [
    "role",
    ...(isSub ? ["parent"] : []),
    "name",
    "employer",
    "contractor",
    "contract_no",
  ];
  const dates = [
    "is_public",
    ...(isPublic ? ["tender_no", "announced_on", "tender_date"] : []),
    "signed_on",
    "site_handover_on",
    "end_on",
  ];
  const value = [
    "kind",
    "amount",
    "vat_rate",
    "performance_bond_amount",
    "advance_amount",
    ...(Number(values["advance_amount"] ?? 0) > 0
      ? ["advance_recovery_rate"]
      : []),
  ];
  const escalation = [
    "price_escalation",
    ...(isEscalated ? ["escalation_b", "base_index_month"] : []),
  ];
  const firmName = (field: string): Promise<string | null> =>
    typeof values[field] === "string" && values[field] !== ""
      ? call<{ name: string }>("party.account:get", values[field]).then(
          ({ name }) => name
        )
      : Promise.resolve(null);
  const sides = useLoad(
    async () => ({
      employer: await firmName("employer"),
      contractor: await firmName("contractor"),
    }),
    [values["employer"], values["contractor"]]
  );

  const save = async (): Promise<void> => {
    let made: { id: string; code: string };
    try {
      made = await call("contract.contract:save", {
        ...form.toSave(),
        ...(isSub ? {} : { parent: null }),
      });
    } catch (cause) {
      const refused = refusedFields(cause);
      const at = [parties, dates, value, [], escalation].findIndex((fields) =>
        fields.some((field) => Object.hasOwn(refused, field))
      );
      if (at < 0) throw cause;
      form.refuse(refused);
      setIndex(at);
      toast.error(sayError(cause));
      return;
    }
    // The contract stands whatever becomes of the rest: both can be done again on its page.
    try {
      if (chosen !== undefined)
        await call("estimate.toContract", {
          estimate: chosen.id,
          contract: made.id,
        });
      if (isApplied)
        await call("contract.applyDeductionTemplate", {
          contract: made.id,
          template,
        });
      toast.success(`${made.code} açıldı.`);
    } catch (cause) {
      toast.error(`${made.code} açıldı. ${sayError(cause)}`);
    }
    land(
      source === "file"
        ? { view: "contract-import", id: made.id }
        : { view: "contract", id: made.id }
    );
  };

  return (
    <>
      <Wizard
        title={isSub ? "Yeni taşeron sözleşmesi" : "Yeni sözleşme"}
        stepIndex={index}
        onStepChange={setIndex}
        finishLabel="Sözleşmeyi aç"
        isDirty={form.isDirty}
        onFinish={save}
        onCancel={() => navigation.navigate({ view: "contracts" })}
        testId="contract-new"
        steps={[
          {
            id: "parties",
            label: "Taraflar",
            validate: () => form.check(parties),
            render: () => (
              <>
                {form.draw(parties)}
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
              </>
            ),
          },
          {
            id: "dates",
            label: "İhale ve süre",
            validate: () => form.check(dates),
            render: () => form.draw(dates),
          },
          {
            id: "value",
            label: "Tür ve bedel",
            validate: () => form.check(value),
            render: () => form.draw(value),
          },
          {
            id: "lines",
            label: "Kalemler",
            render: () => (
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
            ),
          },
          {
            id: "deductions",
            label: "Kesinti ve fiyat farkı",
            validate: () => form.check(escalation),
            render: () => (
              <>
                {form.draw(escalation)}
                <Checkbox
                  label={`Kesintileri şablondan al: ${labelIn(DEDUCTION_TEMPLATES, template)}`}
                  checked={isApplied}
                  onChange={(event) => setApplied(event.target.checked)}
                />
                <p className="construction-note">
                  Oranlar öneridir. Sözleşme açılınca Özet sekmesinde
                  sözleşmenizle karşılaştırıp onaylarsınız.
                </p>
              </>
            ),
          },
          {
            id: "summary",
            label: "Özet",
            render: () => (
              <TotalsList
                testId="contract-new-summary"
                items={[
                  { term: "İşin adı", description: String(values["name"]) },
                  {
                    term: "Sözleşme",
                    description: `${labelIn(CONTRACT_ROLES, String(values["role"]))}, ${labelIn(CONTRACT_KINDS, String(values["kind"])).toLocaleLowerCase("tr")}`,
                  },
                  {
                    term: "İdare / işveren",
                    description: sides.data?.employer ?? "Sizin firmanız",
                  },
                  {
                    term: "Yüklenici / taşeron",
                    description: sides.data?.contractor ?? "Sizin firmanız",
                  },
                  {
                    term: "Kalemler",
                    description:
                      chosen?.name ??
                      (source === "file" ? "Dosyadan alınacak" : "Yazılacak"),
                  },
                  {
                    term: "Kesintiler",
                    description: isApplied
                      ? labelIn(DEDUCTION_TEMPLATES, template)
                      : "Sonra girilecek",
                  },
                  {
                    term: "Fiyat farkı",
                    description: isEscalated ? "Var" : "Yok",
                  },
                  {
                    term: "Sözleşme bedeli (KDV hariç)",
                    description: moneyText(Number(values["amount"])),
                    isTotal: true,
                  },
                ]}
              />
            ),
          },
        ]}
      />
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

/** Yeni sözleşme: the parties, the amount, the lines and the deductions, step by step. */
const ContractNewPage = ({
  parent,
  estimate,
}: {
  readonly parent?: string;
  readonly estimate?: string;
}): ReactElement => {
  const { call } = useEngine();
  const load = useLoad(async () => {
    const { rows } = await call<Page<Estimate>>("estimate.estimate:list", {
      filters: { status: ["draft"] },
      limit: LIST_LIMIT,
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
    <Wizard
      title="Yeni sözleşme"
      steps={[]}
      onFinish={() => undefined}
      isLoading={load.isLoading}
      error={load.error}
      onRetry={load.reload}
      testId="contract-new"
    />
  ) : (
    <ContractForm {...load.data} estimate={estimate} />
  );
};

export { ContractNewPage };
