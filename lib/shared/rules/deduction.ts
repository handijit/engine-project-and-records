/** What a deduction is; the payment treats an advance, a refund and the rest by it. */
const DEDUCTION_KINDS = Object.freeze([
  { value: "stamp_tax", label: "Damga vergisi" },
  { value: "income_tax", label: "Gelir/kurumlar vergisi stopajı" },
  { value: "vat_withholding", label: "KDV tevkifatı" },
  { value: "acceptance", label: "Geçici kabul noksanı kesintisi" },
  { value: "final_account", label: "Kesin hesap kesintisi" },
  { value: "escalation_bond", label: "Fiyat farkı teminatı" },
  { value: "advance_offset", label: "Avans mahsubu" },
  { value: "addition_bond", label: "İş artışı ek kesin teminatı" },
  { value: "sgk", label: "SGK borcu" },
  { value: "tax_debt", label: "Vergi borcu" },
  { value: "employer_debt", label: "İdareye borç" },
  { value: "penalty", label: "Gecikme cezası" },
  { value: "refund", label: "Kesinti iadesi" },
  { value: "other", label: "Diğer kesinti" },
] as const);
type DeductionKind = (typeof DEDUCTION_KINDS)[number]["value"];

/** What a deduction's rate is taken of. */
const DEDUCTION_BASES = Object.freeze([
  { value: "this_payment", label: "Bu hakedişin tutarı (KDV hariç)" },
  { value: "vat", label: "Bu hakedişin KDV’si" },
  { value: "period_work", label: "Bu dönem yapılan iş" },
  { value: "period_work_escalated", label: "Bu dönem yapılan iş × Pn" },
  { value: "period_escalation", label: "Bu dönem fiyat farkı" },
  { value: "addition", label: "Bu dönem iş artışı" },
  { value: "finished_work", label: "Kesin hesabı verilmemiş imalat" },
  { value: "manual", label: "Elle yazılan tutar" },
] as const);
type DeductionBase = (typeof DEDUCTION_BASES)[number]["value"];

/** The sets of deductions a contract starts from; a public one goes by its tender's announcement. */
const DEDUCTION_TEMPLATES = Object.freeze([
  {
    value: "public_2025",
    label: "Kamu yapım işi (ilanı 01.09.2025 ve sonrası)",
  },
  { value: "public_old", label: "Kamu yapım işi (ilanı 01.09.2025 öncesi)" },
  { value: "private", label: "Özel iş ve taşeron" },
] as const);
type DeductionTemplate = (typeof DEDUCTION_TEMPLATES)[number]["value"];

type Deduction = {
  readonly kind: DeductionKind;
  readonly label: string;
  readonly base: DeductionBase;
  /** A share of the base, `Ratio6`; none when the amount is written by hand. */
  readonly rate: number | null;
  /** The law or the clause the rate comes from. */
  readonly basis: string;
};

/** The day the changed standard contract applies from, by the tender's announcement. */
const TEMPLATE_CHANGE = "2025-09-01";
/** A private client keeps back VAT only from this contract amount, VAT included (kuruş). */
const WITHHOLDING_LIMIT = 500_000_000;

const taxes: readonly Deduction[] = [
  {
    kind: "income_tax",
    label: "Gelir/kurumlar vergisi stopajı",
    base: "this_payment",
    rate: 50_000,
    basis:
      "GVK md. 42 ve 94: bir takvim yılında bitmeyen iş; raylı sistem ile gemi inşa ve onarımında %1",
  },
  {
    kind: "vat_withholding",
    label: "KDV tevkifatı",
    base: "vat",
    rate: 400_000,
    basis: "KDV Genel Uygulama Tebliği I/C-2.1.3.2.1: yapım işinde 4/10",
  },
];
const publicSet = (finalAccount: number): readonly Deduction[] => [
  {
    kind: "stamp_tax",
    label: "Damga vergisi",
    base: "this_payment",
    rate: 9_480,
    basis: "488 sayılı Kanun (1) sayılı tablo IV/1-a: binde 9,48",
  },
  ...taxes,
  {
    kind: "acceptance",
    label: "Geçici kabul noksanı kesintisi",
    base: "period_work_escalated",
    rate: 30_000,
    basis: "Tip sözleşme md. 30: anahtar teslimi götürü bedelde %3",
  },
  {
    kind: "final_account",
    label: "Kesin hesap kesintisi",
    base: "finished_work",
    rate: finalAccount,
    basis:
      "Tip sözleşme md. 30: ilanı 01.09.2025 ve sonrası olan ihalede %3, öncesinde %5",
  },
  {
    kind: "escalation_bond",
    label: "Fiyat farkı teminatı",
    base: "period_escalation",
    rate: 60_000,
    basis: "4735 sayılı Kanun md. 12: %6",
  },
  {
    kind: "addition_bond",
    label: "İş artışı ek kesin teminatı",
    base: "addition",
    rate: 60_000,
    basis: "4735 sayılı Kanun md. 12: %6",
  },
];

/** What each set has in a new file; from then on the rows are the user's. */
const READY_DEDUCTIONS: Readonly<
  Record<DeductionTemplate, readonly Deduction[]>
> = Object.freeze({
  public_2025: publicSet(30_000),
  public_old: publicSet(50_000),
  private: taxes,
});

/** What of a contract decides which deductions it is offered. */
type DeductionContract = {
  readonly kind: string;
  readonly is_public: boolean;
  readonly announced_on: string | null;
  readonly signed_on: string;
  readonly site_handover_on: string | null;
  /** The day the work is due, extensions counted. */
  readonly due_on: string | null;
  readonly amount: number;
  /** Pct2. */
  readonly vat_rate: number;
  readonly price_escalation: boolean;
};

const templateFor = ({
  announced_on,
  is_public,
}: Pick<
  DeductionContract,
  "announced_on" | "is_public"
>): DeductionTemplate => {
  if (!is_public) return "private";
  return announced_on !== null && announced_on < TEMPLATE_CHANGE
    ? "public_old"
    : "public_2025";
};

/** Whether a contract has what a deduction is taken for. */
const isAsked = (
  contract: DeductionContract,
  { kind }: Pick<Deduction, "kind">
): boolean => {
  switch (kind) {
    case "stamp_tax":
      return contract.is_public;
    case "income_tax": {
      const start = contract.site_handover_on ?? contract.signed_on;
      return (
        contract.due_on === null ||
        contract.due_on.slice(0, 4) !== start.slice(0, 4)
      );
    }
    case "vat_withholding":
      return (
        contract.is_public ||
        contract.amount * (1 + contract.vat_rate / 10_000) >= WITHHOLDING_LIMIT
      );
    case "acceptance":
      return contract.kind === "lump_sum";
    case "final_account":
      return contract.kind === "unit_price";
    case "escalation_bond":
      return contract.price_escalation;
    default:
      return true;
  }
};

/** The rows of a set a contract is offered. */
const deductionsFor = <Row extends Pick<Deduction, "kind">>(
  contract: DeductionContract,
  rows: readonly Row[]
): readonly Row[] => rows.filter((row) => isAsked(contract, row));

export type {
  Deduction,
  DeductionBase,
  DeductionContract,
  DeductionKind,
  DeductionTemplate,
};
export {
  DEDUCTION_BASES,
  DEDUCTION_KINDS,
  DEDUCTION_TEMPLATES,
  deductionsFor,
  READY_DEDUCTIONS,
  templateFor,
};
