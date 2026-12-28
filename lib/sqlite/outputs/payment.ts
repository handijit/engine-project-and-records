import { uniqueKey } from "@handijitcom/data";
import { sum, toNumber } from "@handijitcom/decimal";
import type { RecordServiceRow } from "@handijitcom/engine-kit";
import {
  analysisPrice,
  constructionError,
  FIRM,
  isShared,
  ITEM,
  monthText,
  NEW_PRICE,
  OBJECTION,
  paymentPaperName,
  readMonth,
  reservationText,
} from "@handijitcom/engine-project-and-records";
import type {
  PaymentLine,
  PaymentRow,
  PaymentSheet,
} from "@handijitcom/engine-project-and-records";

import { needContract } from "../contract";
import { contractLines } from "../contract-lines";
import type { Contract } from "../contract";
import { openObjectionSql } from "../objection";
import { needPayment, stopOf, termsOf } from "../payment";
import { sheetOf } from "../payment-sheet";
import type { ConstructionWorld } from "../world";
import { fileOf, headOf, nameOf, signsOf, upper } from "./signs";
import {
  ANALYSIS,
  ESCALATION,
  FINAL_ACCOUNT,
  OBJECTION_LETTER,
  PAYMENT_REPORT,
  SUB_PAYMENT,
  SUMMARY,
  WORK_DONE_LIST,
} from "./templates-payment";

/** All of a line paid by its share, `Qty4`. */
const HUNDRED = 1_000_000;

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

const reportTitle = (
  isSub: boolean,
  { kind }: Pick<PaymentRow, "kind">
): string =>
  isSub
    ? `taşeron ${kind === "final" ? "kesin " : ""}hakediş raporu`
    : `${letterKind(kind)} raporu`;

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
    const isSub = contract["role"] === "subcontract";
    return {
      contract,
      employer: name(contract["employer"]),
      employerLabel: isSub ? "Ana yüklenici" : "İdare / işveren",
      contractor: name(contract["contractor"]),
      contractorLabel: isSub ? "Taşeron" : "Yüklenici",
    };
  };
  /** The payment once nothing stops it: one with a gap has no paper. */
  const ready = (id: string): PaymentSheet => {
    const sheet = sheetOf(world, id);
    const stop = stopOf(sheet);
    if (stop !== undefined)
      throw constructionError("WRONG_STATUS", stop.text, undefined, {
        reason: stop.code,
      });
    return sheet;
  };
  /**
   * The sentence the report is signed with, of an objection written before the approval. The
   * approval keeps the paper with it or without it; a later petition never touches the paper.
   */
  const reservationOf = ({ contract_role, id }: PaymentRow): string | null => {
    const { petition_on } = data.db
      .prepare(
        `SELECT MIN(o.petition_on) AS petition_on FROM construction_objection o
          WHERE o.payment_id = ? AND ${openObjectionSql("o")}`
      )
      .get(id) as { petition_on: string | null };
    return petition_on === null
      ? null
      : reservationText(contract_role, petition_on);
  };
  const dataOf = (code: string, id: string, own: string) => {
    const sheet = ready(id);
    const { payment } = sheet;
    const contract = needContract(world, payment.contract);
    const lines = sheet.lines.map((line) => ({
      ...line,
      // A lump sum's line is paid by its share, not at a price.
      price: line.is_shared ? null : line.unit_price,
      period_amount: line.cum_amount - line.prev_amount,
    }));
    return {
      ...partiesOf(contract, own),
      document: {
        title:
          code === "payment-report" || code === "sub-payment"
            ? upper(reportTitle(contract["role"] === "subcontract", payment))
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
      // The firm's accounts: on the report a private employer pays by, never on a public job's
      // paper nor on one the firm itself pays.
      isPaidToUs:
        contract["contractor"] === null &&
        contract["role"] === "main" &&
        contract["is_public"] !== true,
      reservation: reservationOf(payment),
    };
  };
  /** A payment's paper by its code: its title, its file's name and whether it is kept. */
  const commonOf = (code: string) => ({
    title: (id: string): string => {
      const { contract_role, no } = needPayment(world, id);
      return `${paymentPaperName(code, contract_role)} ${String(no)}`;
    },
    fileName: (
      id: string,
      _params: unknown,
      printed: Readonly<Record<string, unknown>>
    ) => {
      const { contract_role, no, status } = needPayment(world, id);
      return fileOf(
        paymentPaperName(code, contract_role),
        printed,
        `${String(no)}${status === "approved" ? "" : " taslak"}`
      );
    },
    // Approved again after its approval was taken back, it is another paper: the first one is kept.
    frozen: (id: string): boolean | string => {
      const { reopened, status } = needPayment(world, id);
      if (status !== "approved") return false;
      return reopened === 0 || String(reopened);
    },
  });
  for (const [code, layouts] of [
    ["payment-report", { A4: PAYMENT_REPORT }],
    ["sub-payment", { A4: SUB_PAYMENT }],
    ["summary", { A4: SUMMARY }],
  ] as const)
    outputs.register({
      code,
      layouts,
      ...commonOf(code),
      data: (id, company) => ({
        company,
        ...dataOf(code, id, company.name),
      }),
    });
  outputs.register({
    code: "work-done-list",
    layouts: { "A4-landscape": WORK_DONE_LIST },
    ...commonOf("work-done-list"),
    data: (id, company) => ({
      company,
      ...dataOf("work-done-list", id, company.name),
    }),
    excel: (id) => {
      const { lines } = ready(id);
      return {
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
  /** Every line of the contract beside what was made of it, once its final payment is there. */
  const accountOf = (id: string) => {
    const { lines, payment, totals } = ready(id);
    if (payment.kind !== "final")
      throw constructionError(
        "WRONG_STATUS",
        "Kesin hesap cetveli kesin hakedişle basılır."
      );
    const contract = needContract(world, payment.contract);
    const made = new Map(lines.map((line) => [line.id, line]));
    const rows = contractLines(world, contract.id).map((line) => {
      const done = made.get(line.id);
      const isPercent = isShared(contract, line);
      const planned = isPercent ? HUNDRED : line.contract_qty;
      const qty = done?.cum ?? 0;
      const amount = done?.cum_amount ?? 0;
      return {
        ...line,
        is_shared: isPercent,
        price: isPercent ? null : line.unit_price,
        planned,
        qty,
        difference: qty - planned,
        done_amount: amount,
        amount_difference: amount - line.amount,
      };
    });
    const sumsIn = (of: typeof rows) => ({
      amount: sum(of.map(({ amount }) => amount)),
      done_amount: sum(of.map(({ done_amount }) => done_amount)),
      amount_difference: sum(
        of.map(({ amount_difference }) => amount_difference)
      ),
    });
    return {
      contract,
      payment,
      totals,
      rows,
      sums: sumsIn(rows),
      groups: [...new Set(rows.map(({ group_name }) => group_name))].map(
        (name) => {
          const own = rows.filter(({ group_name }) => group_name === name);
          return { name, ...sumsIn(own), lines: own };
        }
      ),
    };
  };
  outputs.register({
    code: "final-account",
    layouts: { "A4-landscape": FINAL_ACCOUNT },
    ...commonOf("final-account"),
    data: (id, company) => {
      const { groups, sums } = accountOf(id);
      return {
        company,
        ...dataOf("final-account", id, company.name),
        groups,
        sums,
      };
    },
    excel: (id) => {
      const { rows } = accountOf(id);
      return {
        tables: [
          {
            name: "Kesin hesap",
            columns: [
              { header: "İş grubu" },
              { header: "Poz no" },
              { header: "Tanım" },
              { header: "Birim" },
              { header: "Sözleşme miktarı" },
              { header: "Yapılan miktar" },
              { header: "Miktar farkı" },
              { header: "Birim fiyat" },
              { header: "Sözleşme tutarı" },
              { header: "Yapılan tutar" },
              { header: "Tutar farkı" },
            ],
            rows: rows.map((line) => [
              line.group_name,
              line.code,
              line.description,
              line.is_shared ? "%" : line.unit,
              toNumber(line.planned, 4),
              toNumber(line.qty, 4),
              toNumber(line.difference, 4),
              line.price === null ? null : toNumber(line.price, 4),
              toNumber(line.amount, 2),
              toNumber(line.done_amount, 2),
              toNumber(line.amount_difference, 2),
            ]),
          },
        ],
      };
    },
  });
  outputs.register({
    code: "escalation",
    layouts: { A4: ESCALATION },
    ...commonOf("escalation"),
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
    frozen: (id) => {
      const { is_in_report, is_printed } = needObjection(id);
      return is_in_report === true || is_printed === true;
    },
    title: (id) =>
      `${nameOf("objection")} ${String(needPayment(world, needObjection(id)["payment"] as string).no)}`,
    fileName: (_id, _params, printed) =>
      fileOf(nameOf("objection"), printed, printed["no"] as string),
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
    fileName: (_id, _params, printed) => {
      const { code, description } = printed["price"] as {
        readonly code: string;
        readonly description: string;
      };
      return { of: description, document: nameOf("analysis"), detail: code };
    },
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
  return (id) => {
    const payment = needPayment(world, id);
    return [
      "payment-report",
      "sub-payment",
      "summary",
      "work-done-list",
      ...(needContract(world, payment.contract).price_escalation
        ? ["escalation"]
        : []),
      ...(payment.kind === "final" ? ["final-account"] : []),
    ];
  };
};

export { registerPaymentOutputs };
