import { uniqueKey } from "@handijitcom/data";
import { sum, toNumber } from "@handijitcom/decimal";
import type { RecordServiceRow } from "@handijitcom/engine-kit";
import {
  analysisPrice,
  constructionError,
  FIRM,
  ITEM,
  monthText,
  NEW_PRICE,
  OBJECTION,
  readMonth,
} from "@handijitcom/engine-project-and-records";
import type {
  PaymentLine,
  PaymentSheet,
} from "@handijitcom/engine-project-and-records";

import { needContract } from "../contract";
import type { Contract } from "../contract";
import { needPayment, termsOf } from "../payment";
import { sheetOf } from "../payment-sheet";
import type { ConstructionWorld } from "../world";
import { headOf, nameOf, signsOf, upper } from "./signs";
import {
  ANALYSIS,
  ESCALATION,
  OBJECTION_LETTER,
  PAYMENT_REPORT,
  SUB_PAYMENT,
  SUMMARY,
  WORK_DONE_LIST,
} from "./templates-payment";

/** What lines come to: before, in this period and altogether. */
const sumsOf = (lines: readonly PaymentLine[]) => {
  const prev = sum(lines.map(({ prev_amount }) => prev_amount));
  const cum = sum(lines.map(({ cum_amount }) => cum_amount));
  return { prev, period: cum - prev, cum };
};

/** The lines by their work group, in the contract's order. */
const groupsOf = (lines: readonly PaymentLine[]) =>
  [...new Set(lines.map(({ group_name }) => group_name))].map((name, index) => {
    const own = lines.filter(({ group_name }) => group_name === name);
    return { number: String(index + 1), name, ...sumsOf(own), lines: own };
  });

/** A share (`Ratio6`) as a percent. */
const percentText = (rate: number | null): string | null =>
  rate === null
    ? null
    : `%${(rate / 10_000).toLocaleString("tr-TR", { maximumFractionDigits: 4 })}`;

const letterKind = (kind: string): string =>
  kind === "final" ? "kesin hakediş" : "geçici hakediş";

/**
 * The papers of a payment, an objection's petition and a new price's analysis; answers which
 * papers an approved payment keeps as they were.
 */
const registerPaymentOutputs = (
  world: ConstructionWorld
): ((id: string) => readonly string[]) => {
  const { clock, data, outputs, record } = world;
  const partiesOf = (contract: Contract, own: string) => {
    const name = (id: unknown): string =>
      id === null
        ? own
        : ((record(FIRM.id).get(id as string) as RecordServiceRow)[
            "name"
          ] as string);
    return {
      contract,
      employer: name(contract["employer"]),
      contractor: name(contract["contractor"]),
    };
  };
  /** The payment once it is worked out: a draft has nothing to print. */
  const ready = (id: string): PaymentSheet => {
    const sheet = sheetOf(world, id);
    if (sheet.payment.status === "draft")
      throw constructionError("WRONG_STATUS", "Önce hakedişi hesaplayın.");
    return sheet;
  };
  const dataOf = (code: string, id: string, own: string) => {
    const sheet = ready(id);
    const { payment } = sheet;
    const contract = needContract(world, payment.contract);
    const lines = sheet.lines.map((line) => ({
      ...line,
      measure: line.is_shared ? "%" : line.unit,
      // A lump sum's line is paid by its share, not at a price.
      price: line.is_shared ? null : line.unit_price,
      period_amount: line.cum_amount - line.prev_amount,
    }));
    return {
      ...partiesOf(contract, own),
      document: {
        title:
          code === "payment-report"
            ? upper(`${letterKind(payment.kind)} raporu`)
            : headOf(code).title,
        subtitle:
          payment.status === "approved"
            ? `No: ${String(payment.no)}`
            : `No: ${String(payment.no)} · TASLAK`,
      },
      payment,
      no: String(payment.no),
      today: clock.today(),
      extension:
        contract["extension_days"] === 0
          ? "Yok"
          : `${String(contract["extension_days"])} gün`,
      totals: sheet.totals,
      lines,
      groups: groupsOf(lines),
      sums: sumsOf(lines),
      deductions: sheet.deductions
        .filter(({ amount }) => amount !== 0)
        .map((row) => ({ ...row, percent: percentText(row.rate) })),
      signs: signsOf(contract),
      reservation: null,
    };
  };
  const common = {
    title: (code: string) => (id: string) =>
      `${nameOf(code)} ${String(needPayment(world, id).no)}`,
    frozen: (id: string) => needPayment(world, id).status === "approved",
    /** What the contractor wrote beside the signature: born after the paper was made. */
    live: (id: string) => {
      const petition = data.db
        .prepare(
          `SELECT petition_on FROM construction_objection
            WHERE payment_id = ? AND deleted_at IS NULL ORDER BY petition_on LIMIT 1`
        )
        .get(id) as { petition_on: string } | undefined;
      return {
        reservation:
          petition === undefined
            ? null
            : `İdareye verilen ${petition.petition_on.split("-").toReversed().join(".")} tarihli dilekçemde yazılı ihtirazı kayıtla.`,
      };
    },
  };
  for (const [code, layouts] of [
    ["payment-report", { A4: PAYMENT_REPORT }],
    ["sub-payment", { A4: SUB_PAYMENT }],
    ["summary", { A4: SUMMARY }],
  ] as const)
    outputs.register({
      code,
      layouts,
      ...common,
      title: common.title(code),
      data: (id, company) => ({
        company,
        ...dataOf(code, id, company.name),
      }),
    });
  outputs.register({
    code: "work-done-list",
    layouts: { "A4-landscape": WORK_DONE_LIST },
    title: common.title("work-done-list"),
    frozen: common.frozen,
    data: (id, company) => ({
      company,
      ...dataOf("work-done-list", id, company.name),
    }),
    excel: (id) => {
      const { lines, payment } = ready(id);
      return {
        fileName: `${payment.contract_code} hakediş ${String(payment.no)}.xlsx`,
        tables: [
          {
            name: "Yapılan işler",
            columns: [
              { header: "İş grubu" },
              { header: "Poz no" },
              { header: "Tanım" },
              { header: "Birim" },
              { header: "Önceki miktar" },
              { header: "Bu dönem" },
              { header: "Toplam miktar" },
              { header: "Birim fiyat" },
              { header: "Önceki tutar" },
              { header: "Bu dönem tutarı" },
              { header: "Toplam tutar" },
            ],
            rows: lines.map((line) => [
              line.group_name,
              line.code,
              line.description,
              line.is_shared ? "%" : line.unit,
              toNumber(line.prev, 4),
              toNumber(line.period, 4),
              toNumber(line.cum, 4),
              line.is_shared ? null : toNumber(line.unit_price, 4),
              toNumber(line.prev_amount, 2),
              toNumber(line.cum_amount - line.prev_amount, 2),
              toNumber(line.cum_amount, 2),
            ]),
          },
        ],
      };
    },
  });
  outputs.register({
    code: "escalation",
    layouts: { A4: ESCALATION },
    title: common.title("escalation"),
    frozen: common.frozen,
    data: (id, company) => {
      const values = dataOf("escalation", id, company.name);
      const { contract } = values;
      const { coefficients } = termsOf(world, contract.id);
      const base = readMonth(contract["base_index_month"] as string) as string;
      const find = data.db.prepare(
        `SELECT value FROM construction_index_value
          WHERE name_key = ? AND month = ? AND deleted_at IS NULL`
      );
      const valueOf = (index: string, month: string): number | null =>
        (find.get(uniqueKey(index), month) as { value: number } | undefined)
          ?.value ?? null;
      const { escalation } = ready(id);
      return {
        company,
        ...values,
        base: monthText(base),
        difference: sum(escalation.map(({ amount }) => amount ?? 0)),
        months: escalation.map((row) => ({
          ...row,
          title: upper(
            `${monthText(row.work_month)} işi${
              row.settles_id !== null
                ? " (önceki hakedişte sonraya bırakılan)"
                : row.status === "deferred"
                  ? " (fiyat farkı sonraya bırakıldı)"
                  : ""
            }`
          ),
          index: monthText(row.index_month),
          indices: coefficients.map(({ coef, index_name, symbol }) => ({
            symbol,
            index_name,
            coef,
            first: valueOf(index_name, base),
            now: valueOf(index_name, row.index_month),
          })),
        })),
      };
    },
  });

  const needObjection = (id: string): RecordServiceRow => {
    const row = record(OBJECTION.id).get(id);
    if (row === null)
      throw constructionError("NOT_FOUND", "İtiraz bulunamadı.");
    return row;
  };
  outputs.register({
    code: "objection",
    layouts: { A4: OBJECTION_LETTER },
    title: (id) =>
      `${nameOf("objection")} ${String(needPayment(world, needObjection(id)["payment"] as string).no)}`,
    data: (id, company) => {
      const objection = needObjection(id);
      const payment = needPayment(world, objection["payment"] as string);
      return {
        company,
        document: headOf("objection"),
        ...partiesOf(needContract(world, payment.contract), company.name),
        no: String(payment.no),
        kindName: letterKind(payment.kind),
        totals: payment,
        objection,
      };
    },
  });
  outputs.register({
    code: "analysis",
    layouts: { A4: ANALYSIS },
    title: (id) =>
      `${nameOf("analysis")} ${(record(NEW_PRICE.id).get(id) as RecordServiceRow)["code"] as string}`,
    data: (id, company) => {
      const price = record(NEW_PRICE.id).get(id) as RecordServiceRow;
      const lines = (
        price["lines"] as readonly { item: string; qty: number }[]
      ).map(({ item, qty }) => ({
        ...(record(ITEM.id).get(item) as RecordServiceRow & {
          unit_price: number;
        }),
        qty,
      }));
      const { amounts, overhead, subtotal } = analysisPrice(
        lines.map(({ qty, unit_price }) => ({ qty, price: unit_price })),
        price["overhead_rate"] as number
      );
      return {
        company,
        document: headOf("analysis"),
        price,
        today: clock.today(),
        lines: lines.map((line, index) => ({
          ...line,
          amount: amounts[index],
        })),
        subtotal,
        overhead,
      };
    },
  });
  return (id) => [
    "payment-report",
    "sub-payment",
    "summary",
    "work-done-list",
    ...(needContract(world, needPayment(world, id).contract).price_escalation
      ? ["escalation"]
      : []),
  ];
};

export { registerPaymentOutputs };
