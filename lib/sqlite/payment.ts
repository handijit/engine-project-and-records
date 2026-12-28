import { uniqueKey } from "@handijitcom/data";
import { createStore } from "@handijitcom/data/sqlite";
import { mulDiv, sum } from "@handijitcom/decimal";
import type { RecordServiceRow } from "@handijitcom/engine-kit";
import { replaceChildren } from "@handijitcom/engine-kit/sqlite";
import {
  advanceOf,
  baseAmount,
  constructionError,
  dayAfter,
  doneAmount,
  escalationOf,
  isShared,
  monthsBetween,
  monthText,
  overMonths,
  PAYMENT,
  pnOf,
  readMonth,
  totalsOf,
  workByMonth,
} from "@handijitcom/engine-project-and-records";
import type {
  Coefficient,
  Deduction,
  DeductionAmount,
  EscalationRow,
  ExtraKind,
  LedgerLine,
  MissingIndex,
  PaymentCheck,
  PaymentKind,
  PaymentRow,
  PaymentTotals,
} from "@handijitcom/engine-project-and-records";

import { needContract } from "./contract";
import type { Contract } from "./contract";
import { ledgerOf } from "./ledger";
import { CONSTRUCTION_TABLE } from "./schema";
import type { ConstructionWorld } from "./world";

const WHOLE = 1_000_000;

/** A payment as its record reads it. */
type Payment = RecordServiceRow & PaymentRow;

/** What the user says of a payment beside its period. */
type Given = {
  readonly months: readonly {
    readonly month: string;
    readonly index_month: string;
    /** The month's work; none to let the measurements say it. */
    readonly work: number | null;
    /** What the measurements said when `work` was kept; none when it is said now. */
    readonly measured: number | null;
    readonly is_deferred: boolean;
  }[];
  /** The amounts written for the deductions whose base is not the payment's own. */
  readonly entered: readonly {
    readonly deduction: string;
    readonly amount: number;
  }[];
  /** The deductions of this payment alone; a refund's amount is what goes back. */
  readonly extras: readonly {
    readonly kind: ExtraKind;
    readonly label: string;
    readonly amount: number;
    readonly note: string;
    readonly refund_of: string;
  }[];
};

/** A line as a payment keeps it. */
type PaidLine = {
  readonly contract_line_id: string;
  readonly prev_qty: number;
  readonly period_qty: number;
  readonly cum_qty: number;
  readonly unit_price: number;
  readonly cum_amount: number;
};

/** All a payment comes to. */
type PaymentResult = {
  readonly totals: PaymentTotals;
  readonly lines: readonly PaidLine[];
  readonly escalation: readonly EscalationRow[];
  readonly deductions: readonly DeductionAmount[];
};

/** A payment worked out: what it comes to and what stands in its way. */
type WorkedPayment = PaymentResult & {
  readonly ledger: readonly LedgerLine[];
  readonly checks: readonly PaymentCheck[];
  readonly missing: readonly MissingIndex[];
  readonly unconfirmed: readonly DeductionTerm[];
};

type World = Pick<ConstructionWorld, "data" | "record">;

const needPayment = (
  { record }: Pick<World, "record">,
  id: string
): Payment => {
  const row = record(PAYMENT.id).get(id);
  if (row === null) throw constructionError("NOT_FOUND", "Hakediş bulunamadı.");
  return row as Payment;
};

/** A payment's totals alone. */
const totalsIn = ({
  a,
  b,
  c,
  d,
  e,
  f,
  g,
  h,
  payable,
}: PaymentTotals): PaymentTotals => ({ a, b, c, d, e, f, g, h, payable });

type LastPayment = Pick<PaymentTotals, "a" | "b" | "c"> & {
  readonly no: number;
  readonly kind: PaymentKind;
  readonly period_end: string;
};
/** The last approved payment of a contract. */
const lastPayment = (
  { data: { db } }: Pick<World, "data">,
  contract: string
): LastPayment | null =>
  (db
    .prepare(
      `SELECT no, kind, period_end, a_amount AS a, b_amount AS b, c_amount AS c
        FROM construction_payment
        WHERE contract_id = ? AND status = 'approved' AND deleted_at IS NULL
        ORDER BY no DESC LIMIT 1`
    )
    .get(contract) as LastPayment | undefined) ?? null;

type DeductionTerm = Deduction & {
  readonly id: string;
  readonly confirmed_at: string | null;
};
const termsOf = (
  { data: { db } }: Pick<World, "data">,
  contract: string
): {
  readonly deductions: readonly DeductionTerm[];
  readonly coefficients: readonly Coefficient[];
  readonly planned: readonly { month: string; amount: number }[];
} => ({
  deductions: db
    .prepare(
      `SELECT id, kind, label, base, rate, basis, confirmed_at
        FROM construction_deduction_def WHERE contract_id = ? AND deleted_at IS NULL
        ORDER BY sort_order, id`
    )
    .all(contract) as DeductionTerm[],
  coefficients: db
    .prepare(
      `SELECT symbol, index_name, coef FROM construction_escalation_coef
        WHERE contract_id = ? AND deleted_at IS NULL ORDER BY sort_order`
    )
    .all(contract) as Coefficient[],
  planned: db
    .prepare(
      `SELECT month, planned_amount AS amount FROM construction_schedule
        WHERE contract_id = ? AND deleted_at IS NULL ORDER BY month`
    )
    .all(contract) as { month: string; amount: number }[],
});

const APPROVED = `FROM construction_payment_deduction d
  JOIN construction_payment p ON p.id = d.payment_id AND p.deleted_at IS NULL
  WHERE p.contract_id = ? AND p.status = 'approved' AND d.deleted_at IS NULL`;

/** The advance the approved payments took back. */
const advanceTaken = (
  { data: { db } }: Pick<World, "data">,
  contract: string
): number =>
  (
    db
      .prepare(
        `SELECT IFNULL(SUM(d.amount), 0) AS taken ${APPROVED} AND d.kind = 'advance_offset'`
      )
      .get(contract) as { taken: number }
  ).taken;

/** What each deduction still keeps back of the contractor, what was given back counted. */
type Withheld = { readonly label: string; readonly amount: number };
const withheldOf = (
  { data: { db } }: Pick<World, "data">,
  contract: string
): readonly Withheld[] =>
  db
    .prepare(
      `SELECT IIF(d.refund_of = '', d.label, d.refund_of) AS label, SUM(d.amount) AS amount
        ${APPROVED} AND d.kind <> 'advance_offset'
        GROUP BY 1 HAVING SUM(d.amount) > 0 ORDER BY 1`
    )
    .all(contract) as Withheld[];

type PutOff = {
  readonly id: string;
  readonly work_month: string;
  readonly index_month: string;
  readonly work_amount: number;
  readonly advance_amount: number;
};
/** The months whose price difference was put off and is not paid yet. */
const putOffOf = (
  { data: { db } }: Pick<World, "data">,
  contract: string
): readonly PutOff[] =>
  db
    .prepare(
      `SELECT e.id AS id, e.work_month AS work_month, e.index_month AS index_month,
          e.work_amount AS work_amount, e.advance_amount AS advance_amount
        FROM construction_payment_escalation e
        JOIN construction_payment p ON p.id = e.payment_id AND p.deleted_at IS NULL
        WHERE p.contract_id = ? AND p.status = 'approved' AND e.status = 'deferred'
          AND e.deleted_at IS NULL AND NOT EXISTS (
            SELECT 1 FROM construction_payment_escalation s
              JOIN construction_payment q ON q.id = s.payment_id AND q.deleted_at IS NULL
              WHERE s.settles_id = e.id AND s.deleted_at IS NULL AND q.status = 'approved')
        ORDER BY e.work_month, p.no`
    )
    .all(contract) as PutOff[];

/** What is kept of a payment under it, in the order it is printed. */
const keptOf = (
  { data: { db } }: Pick<World, "data">,
  id: string
): Omit<PaymentResult, "totals"> => ({
  lines: db
    .prepare(
      `SELECT l.contract_line_id AS contract_line_id, l.prev_qty AS prev_qty,
          l.period_qty AS period_qty, l.cum_qty AS cum_qty, l.unit_price AS unit_price,
          l.cum_amount AS cum_amount
        FROM construction_payment_line l
        JOIN construction_contract_line c ON c.id = l.contract_line_id
        WHERE l.payment_id = ? AND l.deleted_at IS NULL
        ORDER BY c.is_addition, c.sort_order, c.id`
    )
    .all(id) as PaidLine[],
  escalation: db
    .prepare(
      `SELECT work_month, index_month, work_amount, measured_amount, advance_amount, b, pn, amount,
          status, settles_id
        FROM construction_payment_escalation WHERE payment_id = ? AND deleted_at IS NULL
        ORDER BY settles_id IS NULL, work_month, settles_id`
    )
    .all(id) as EscalationRow[],
  deductions: db
    .prepare(
      `SELECT deduction_def_id, kind, label, entered_amount, base_amount, rate, amount, note,
          refund_of
        FROM construction_payment_deduction WHERE payment_id = ? AND deleted_at IS NULL
        ORDER BY sort_order`
    )
    .all(id) as DeductionAmount[],
});

/** What the user said of a payment, read back from what is kept of it. */
const givenOf = ({
  deductions,
  escalation,
}: Pick<PaymentResult, "deductions" | "escalation">): Given => ({
  months: escalation
    .filter(({ settles_id }) => settles_id === null)
    .map(
      ({ index_month, measured_amount, status, work_amount, work_month }) => ({
        month: work_month,
        index_month,
        work: work_amount,
        measured: measured_amount,
        is_deferred: status === "deferred",
      })
    ),
  entered: deductions.flatMap(({ deduction_def_id, entered_amount }) =>
    deduction_def_id === null || entered_amount === null
      ? []
      : [{ deduction: deduction_def_id, amount: entered_amount }]
  ),
  extras: deductions.flatMap(
    ({ amount, deduction_def_id, kind, label, note, refund_of }) =>
      deduction_def_id === null
        ? [
            {
              kind: kind as ExtraKind,
              label,
              amount: Math.abs(amount),
              note,
              refund_of,
            },
          ]
        : []
  ),
});

/** The law's bounds of work beyond a public contract (4735 md. 24), as shares of its amount. */
const LIMITS = { unit_price: 1_200_000, lump_sum: 1_100_000 } as const;

const lira = (kurus: number): string =>
  `${(kurus / 100).toLocaleString("tr-TR", { minimumFractionDigits: 2 })} TL`;
const some = (names: readonly string[]): string =>
  names.length > 3
    ? `${names.slice(0, 3).join(", ")} ve ${String(names.length - 3)} kalem daha`
    : names.join(", ");

/** The deductions whose rates nobody has looked at and confirmed yet. */
const unconfirmedIn = (
  deductions: readonly DeductionTerm[]
): readonly DeductionTerm[] =>
  deductions.filter(({ confirmed_at }) => confirmed_at === null);

/** What to look at in a payment that is not about its price difference. */
const checksOf = (
  world: World,
  {
    contract,
    deductions,
    ledger,
    payment,
    planned,
    totals,
  }: {
    readonly contract: Contract;
    readonly payment: Payment;
    readonly ledger: readonly LedgerLine[];
    readonly deductions: readonly DeductionTerm[];
    readonly planned: readonly { month: string; amount: number }[];
    readonly totals: PaymentTotals;
  }
): readonly PaymentCheck[] => {
  const checks: PaymentCheck[] = [];
  const say = (
    isSaid: boolean,
    level: PaymentCheck["level"],
    code: string,
    text: () => string
  ): void => {
    if (isSaid) checks.push({ level, code, text: text() });
  };
  const weight = sum(
    ledger.filter((line) => isShared(contract, line)).map((line) => line.weight)
  );
  say(
    ledger.length === 0,
    "error",
    "lines",
    () => "Sözleşmenin kalemi yok; önce kalemlerini yazın."
  );
  say(
    ledger.length > 0 && contract.kind === "lump_sum" && weight !== WHOLE,
    "error",
    "weights",
    () =>
      `Ödeme yüzdelerinin toplamı %${(weight / 10_000).toLocaleString("tr-TR", { maximumFractionDigits: 4 })}; %100 olmalı.`
  );
  say(
    deductions.length === 0,
    "warning",
    "noDeductions",
    () =>
      "Sözleşmede hiç kesinti tanımlı değil; varsa sözleşmenin özetinden ekleyin."
  );
  const { count } = world.data.db
    .prepare(
      `SELECT COUNT(*) AS count FROM construction_measurement
        WHERE ? IN (contract_id, subcontract_id) AND status <> 'approved'
          AND measured_on <= ? AND deleted_at IS NULL`
    )
    .get(contract.id, payment.period_end) as { count: number };
  say(
    count > 0,
    "warning",
    "measurements",
    () =>
      `Dönem sonuna kadar ölçülmüş ${String(count)} ataşman onaylı değil; bu hakedişe girmez.`
  );
  // A correction measured on a day before what it corrects.
  const minus = ledger.filter(({ cum }) => cum < 0);
  say(
    minus.length > 0,
    "error",
    "minusLines",
    () =>
      `Dönem sonuna kadar yapılandan fazlası düşülen kalemler: ${some(minus.map(({ code }) => code))}. Düzeltme ataşmanının tarihine bakın.`
  );
  const over = ledger.filter(
    (line) => !isShared(contract, line) && line.cum > line.contract_qty
  );
  say(
    over.length > 0,
    "warning",
    "overLines",
    () =>
      `Sözleşmedeki miktarı aşan kalemler: ${some(over.map(({ code }) => code))}.`
  );
  const limit = LIMITS[contract.kind as keyof typeof LIMITS];
  say(
    contract["is_public"] === true &&
      totals.a > mulDiv(contract.amount, limit, WHOLE),
    "warning",
    "limit",
    () =>
      `Yapılan iş, sözleşme bedelinin %${String(limit / 10_000 - 100)} fazlasını geçti; iş artışının sınırına bakın (4735 md. 24).`
  );
  // The months the period has seen to their end.
  const due = sum(
    planned
      .filter(
        ({ month }) => month < dayAfter(payment.period_end, 1).slice(0, 7)
      )
      .map(({ amount }) => amount)
  );
  say(
    due > Math.max(totals.a, 0),
    "warning",
    "schedule",
    () =>
      `İş programının gerisindesiniz: ${lira(due)} yapılmış olmalıydı, ${lira(totals.a)} yapıldı.${
        contract.price_escalation
          ? " Geciken işte programdaki ayın endeksi daha düşükse o uygulanır; fiyat farkında endeks ayını değiştirin."
          : ""
      }`
  );
  say(
    totals.e === 0,
    "warning",
    "nothing",
    () => "Bu dönemde hakedişe girecek iş yok."
  );
  say(totals.payable < 0, "warning", "payable", () =>
    totals.e < 0
      ? "Bu dönem yapılan iş eksi: düşülen, yapılandan fazla. Ödenecek tutar eksi."
      : "Kesintiler tahakkuktan fazla; ödenecek tutar eksi."
  );
  const waiting = unconfirmedIn(deductions);
  say(
    waiting.length > 0,
    "warning",
    "deductions",
    () =>
      `Bu oranlar ilk kez kullanılıyor: ${waiting.map(({ label }) => label).join(", ")}. Hakedişi onaylarken bir kez sorulur.`
  );
  return checks;
};

/** Works a payment out of the approved measurements, the contract's terms and what the user said. */
const workPayment = (
  world: World,
  payment: Payment,
  given: Given
): WorkedPayment => {
  const { db } = world.data;
  const contract = needContract(world, payment.contract);
  const { coefficients, deductions, planned } = termsOf(world, contract.id);
  const before = lastPayment(world, contract.id) ?? { a: 0, b: 0, c: 0 };
  const ledger = ledgerOf(world, contract.id, payment.period_end);
  const lines = ledger
    .filter(({ cum, prev }) => cum !== 0 || prev !== 0)
    .map((line) => ({
      contract_line_id: line.id,
      prev_qty: line.prev,
      period_qty: line.period,
      cum_qty: line.cum,
      unit_price: line.unit_price,
      cum_amount: doneAmount(contract, line, line.cum),
    }));
  const made = (line: LedgerLine): number =>
    doneAmount(contract, line, line.cum) -
    doneAmount(contract, line, line.prev);
  // What this period adds: an opening's printed total stands, its lines' roundings do not count.
  const work = sum(ledger.map(made));
  const a = before.a + work;

  const offset = deductions.find(({ kind }) => kind === "advance_offset");
  const advance =
    offset === undefined
      ? 0
      : advanceOf({
          work,
          rate: offset.rate as number,
          left: contract.advance_amount - advanceTaken(world, contract.id),
          isAll: payment.is_last_interim || payment.kind === "final",
        });

  const checks: PaymentCheck[] = [];
  const missing: MissingIndex[] = [];
  const escalation: EscalationRow[] = [];
  let escalated = work;
  if (contract.price_escalation) {
    const b = contract["escalation_b"] as number;
    const base = readMonth(contract["base_index_month"] as string) as string;
    const find = db.prepare(
      `SELECT value FROM construction_index_value
        WHERE name_key = ? AND month = ? AND deleted_at IS NULL`
    );
    const pnFor = (month: string) =>
      pnOf(
        coefficients,
        (index, of) =>
          (find.get(uniqueKey(index), of) as { value: number } | undefined)
            ?.value ?? null,
        base,
        month
      );
    if (coefficients.length === 0)
      checks.push({
        level: "error",
        code: "coefficients",
        text: "Fiyat farkının katsayıları yazılmadı; sözleşmenin özetinde yazın.",
      });
    else {
      for (const { id, ...row } of putOffOf(world, contract.id)) {
        const found = pnFor(row.index_month);
        if ("missing" in found)
          checks.push({
            level: "warning",
            code: "putOff",
            text: `${monthText(row.work_month)} işinin fiyat farkı sonraya bırakılmıştı; endeksleri yazılınca bu hakedişe ayrı satır olarak girer.`,
          });
        else
          escalation.push({
            ...row,
            measured_amount: null,
            b,
            pn: found.pn,
            amount: escalationOf(
              { work: row.work_amount, advance: row.advance_amount },
              b,
              found.pn
            ),
            status: "calculated",
            settles_id: id,
          });
      }
      const months = monthsBetween(payment.period_start, payment.period_end);
      const said = new Map(given.months.map((row) => [row.month, row]));
      const measured = workByMonth(contract, ledger, months, work);
      const own = months.map((month) => said.get(month)?.work ?? null);
      // A split stands while the measurements say of every month what they said when it was kept.
      const isMoved = months.some((month, index) => {
        const then = said.get(month)?.measured ?? null;
        return then !== null && then !== measured[index];
      });
      const works =
        !isMoved &&
        own.every((value) => value !== null) &&
        sum(own as number[]) === work
          ? (own as number[])
          : measured;
      const advances = overMonths(advance, works);
      months.forEach((month, index) => {
        const index_month = said.get(month)?.index_month ?? month;
        const isDeferred = said.get(month)?.is_deferred === true;
        const share = {
          work: works[index] as number,
          advance: advances[index] as number,
        };
        const found = pnFor(index_month);
        // A month without work has no difference to look for.
        const isKnown = !isDeferred && share.work !== 0;
        if (isKnown && "missing" in found) missing.push(...found.missing);
        const pn = isKnown && "pn" in found ? found.pn : null;
        escalation.push({
          work_month: month,
          index_month,
          work_amount: share.work,
          measured_amount: measured[index] as number,
          advance_amount: share.advance,
          b,
          pn,
          amount: pn === null ? null : escalationOf(share, b, pn),
          status: isDeferred ? "deferred" : "calculated",
          settles_id: null,
        });
      });
      escalated += sum(
        escalation.map(({ pn, work_amount }) =>
          pn === null ? 0 : mulDiv(work_amount, pn - WHOLE, WHOLE)
        )
      );
    }
  }
  const wanted = [
    ...new Set(
      missing.map(
        ({ index_name, month }) => `${index_name} ${monthText(month)}`
      )
    ),
  ];
  if (wanted.length > 0)
    checks.push({
      level: "error",
      code: "indices",
      text: `Endeksi yazılmamış: ${wanted.join(", ")}. Endeksleri yazın ya da o ayın fiyat farkını sonraya bırakın.`,
    });

  const difference = sum(escalation.map(({ amount }) => amount ?? 0));
  const totals = totalsOf({
    a,
    before,
    escalation: difference,
    vatRate: contract["vat_rate"] as number,
  });
  const figures = {
    e: totals.e,
    f: totals.f,
    work,
    escalated,
    escalation: difference,
    addition: sum(ledger.filter(({ is_addition }) => is_addition).map(made)),
  };
  const entered = new Map(
    given.entered.map(({ amount, deduction }) => [deduction, amount])
  );
  const amounts: DeductionAmount[] = [
    ...deductions.map(({ base, id, kind, label, rate }) => {
      const isWritten = base === "manual" || base === "finished_work";
      const typed = isWritten ? (entered.get(id) ?? 0) : null;
      const base_amount = baseAmount(base, figures, typed ?? 0);
      return {
        deduction_def_id: id,
        kind,
        label,
        entered_amount: typed,
        base_amount,
        rate,
        amount:
          kind === "advance_offset"
            ? advance
            : rate === null
              ? base_amount
              : mulDiv(base_amount, rate, WHOLE),
        note: "",
        refund_of: "",
      };
    }),
    ...given.extras.map(({ amount, kind, label, note, refund_of }) => ({
      deduction_def_id: null,
      kind,
      label,
      entered_amount: null,
      base_amount: null,
      rate: null,
      amount: kind === "refund" ? -amount : amount,
      note,
      refund_of,
    })),
  ];
  const labels = amounts.map(({ label }) => label);
  const twice = labels.filter((label, at) => labels.indexOf(label) !== at);
  if (twice.length > 0)
    checks.push({
      level: "error",
      code: "sameDeduction",
      text: `Aynı adla iki kesinti var: ${some(twice)}. Bu hakedişe eklediğinizi çıkarıp başka adla yazın.`,
    });
  const h = sum(amounts.map(({ amount }) => amount));
  const all = { ...totals, h, payable: totals.g - h };
  return {
    totals: all,
    lines,
    escalation,
    deductions: amounts,
    ledger,
    missing,
    unconfirmed: unconfirmedIn(deductions),
    checks: [
      ...checks,
      ...checksOf(world, {
        contract,
        payment,
        ledger,
        deductions,
        planned,
        totals: all,
      }),
    ],
  };
};

/** What stops a payment's approval; the first of it. */
const stopOf = ({
  checks,
}: Pick<WorkedPayment, "checks">): PaymentCheck | undefined =>
  checks.find(({ level }) => level === "error");

/** Where a payment that is not approved stands: a draft while something stops it. */
const stateOf = (worked: WorkedPayment): "calculated" | "draft" =>
  stopOf(worked) === undefined ? "calculated" : "draft";

const NOTHING: PaymentTotals = {
  a: 0,
  b: 0,
  c: 0,
  d: 0,
  e: 0,
  f: 0,
  g: 0,
  h: 0,
  payable: 0,
};
/** What is kept of a payment: only what the user said of it while something stops it. */
const keepable = (worked: WorkedPayment): PaymentResult =>
  stateOf(worked) === "draft"
    ? { ...worked, lines: [], totals: NOTHING }
    : worked;

/** Keeps what a payment came to, over what was kept of it. */
const keepPayment = (
  { data }: Pick<World, "data">,
  { id, version }: Pick<Payment, "id" | "version">,
  worked: WorkedPayment
): void => {
  const { deductions, escalation, lines, totals } = keepable(worked);
  const parent = { payment_id: id };
  replaceChildren(
    data,
    CONSTRUCTION_TABLE.payment_line,
    parent,
    ["contract_line_id"],
    lines
  );
  replaceChildren(
    data,
    CONSTRUCTION_TABLE.payment_escalation,
    parent,
    ["work_month", "settles_id"],
    escalation
  );
  replaceChildren(
    data,
    CONSTRUCTION_TABLE.payment_deduction,
    parent,
    ["sort_order"],
    deductions.map((row, sort_order) => ({ ...row, sort_order }))
  );
  createStore(data, CONSTRUCTION_TABLE.payment).update(id, version, {
    a_amount: totals.a,
    b_amount: totals.b,
    c_amount: totals.c,
    d_amount: totals.d,
    e_amount: totals.e,
    f_amount: totals.f,
    g_amount: totals.g,
    h_amount: totals.h,
    payable_amount: totals.payable,
    status: stateOf(worked),
  });
};

/** Whether what is kept of a payment is what it comes to now. */
const isCurrent = (
  world: Pick<World, "data">,
  payment: Payment,
  worked: WorkedPayment
): boolean => {
  const text = (result: PaymentResult): string =>
    JSON.stringify([
      totalsIn(result.totals),
      result.lines.map((line) => [
        line.contract_line_id,
        line.prev_qty,
        line.cum_qty,
        line.cum_amount,
      ]),
      result.escalation.map((row) => [
        row.work_month,
        row.index_month,
        row.work_amount,
        row.measured_amount,
        row.b,
        row.pn,
        row.amount,
        row.settles_id,
      ]),
      result.deductions.map((row) => [row.label, row.rate, row.amount]),
    ]);
  return (
    payment.status === stateOf(worked) &&
    text({ totals: payment, ...keptOf(world, payment.id) }) ===
      text(keepable(worked))
  );
};

/** Works an open payment out of what is there now and keeps it, when it is not kept so already. */
const refreshPayment = (world: World, id: string): WorkedPayment => {
  const payment = needPayment(world, id);
  const worked = workPayment(world, payment, givenOf(keptOf(world, id)));
  if (!isCurrent(world, payment, worked)) keepPayment(world, payment, worked);
  return worked;
};

export type { Given, Payment, PaymentResult, WorkedPayment };
export {
  advanceTaken,
  givenOf,
  isCurrent,
  keepPayment,
  keptOf,
  lastPayment,
  needPayment,
  NOTHING,
  refreshPayment,
  some,
  stateOf,
  stopOf,
  termsOf,
  totalsIn,
  withheldOf,
  workPayment,
};
