import { createStore } from "@handijitcom/data/sqlite";
import { sum } from "@handijitcom/decimal";
import {
  constructionError,
  doneAmount,
  fieldErrors,
  isShared,
} from "@handijitcom/engine-project-and-records";

import { needOpen } from "./contract";
import { contractLines } from "./contract-lines";
import { CONSTRUCTION_TABLE } from "./schema";
import type { ConstructionWorld } from "./world";

/** The whole of a lump sum's line, in percent. */
const ALL = 1_000_000;

type OpeningInput = {
  readonly contract: string;
  /** The last payment made before the program. */
  readonly no: number;
  readonly periodEnd: string;
  /** Its A and B, in kuruş. */
  readonly a: number;
  readonly b: number;
  /** The advance taken back until then. */
  readonly advance: number;
  /** What was made of each line until then: a quantity, or a lump sum's percent (`Qty4`). */
  readonly lines: readonly { readonly line: string; readonly done: number }[];
};

type Opening = Omit<OpeningInput, "contract"> & { readonly id: string };

const readOpening = (
  { data: { db } }: Pick<ConstructionWorld, "data">,
  contract: string
): Opening | null => {
  const row = db
    .prepare(
      `SELECT p.id AS id, p.no AS no, p.period_end AS periodEnd, p.a_amount AS a, p.b_amount AS b,
        (SELECT IFNULL(SUM(d.amount), 0) FROM construction_payment_deduction d
          WHERE d.payment_id = p.id AND d.deleted_at IS NULL) AS advance
        FROM construction_payment p
        WHERE p.contract_id = ? AND p.is_opening = 1 AND p.deleted_at IS NULL`
    )
    .get(contract) as Omit<Opening, "lines"> | undefined;
  return row === undefined
    ? null
    : {
        ...row,
        lines: db
          .prepare(
            `SELECT contract_line_id AS line, cum_qty AS done FROM construction_payment_line
              WHERE payment_id = ? AND deleted_at IS NULL`
          )
          .all(row.id) as Opening["lines"],
      };
};

/**
 * The payments made before the program as one approved payment: the next one's earlier column.
 * Its A is the printed one; the lines may differ from it by their own roundings and no more.
 */
const writeOpening = (
  world: ConstructionWorld,
  { a, advance, b, contract: id, lines, no, periodEnd }: OpeningInput
): { readonly id: string } => {
  const { clock, data } = world;
  const contract = needOpen(world, id);
  if (
    data.db
      .prepare(
        "SELECT 1 FROM construction_payment WHERE contract_id = ? AND deleted_at IS NULL"
      )
      .get(id) !== undefined
  )
    throw constructionError(
      "CONFLICT",
      "Bu sözleşmede hakediş var; önceki kümülatifler ilk hakedişten önce girilir."
    );
  if (advance > contract.advance_amount)
    throw constructionError(
      "INVALID",
      "Mahsup edilen avans, verilen avanstan fazla olamaz.",
      "advance"
    );
  const own = new Map(contractLines(world, id).map((line) => [line.id, line]));
  const written = lines
    .filter(({ done }) => done > 0)
    .map(({ done, line }) => {
      const row = own.get(line);
      if (row === undefined)
        throw constructionError("NOT_FOUND", "Sözleşme kalemi bulunamadı.");
      return {
        row,
        done,
        isOver: isShared(contract, row) && done > ALL,
        amount: doneAmount(contract, row, done),
      };
    });
  const over = written.filter(({ isOver }) => isOver);
  if (over.length > 0)
    throw fieldErrors(
      over.map(({ row }) => ({
        field: `lines.${row.id}`,
        message: `${row.code}: gerçekleşme %100’ü aşamaz.`,
      }))
    );
  const total = sum(written.map(({ amount }) => amount));
  if (Math.abs(total - a) > written.length)
    throw constructionError(
      "INVALID",
      "Kalemlerin toplamı yazdığınız iş tutarını tutmuyor.",
      "a",
      { total, difference: total - a }
    );
  const c = a + b;
  const payment = createStore(data, CONSTRUCTION_TABLE.payment).insert({
    contract_id: id,
    no,
    is_opening: 1,
    kind: "interim",
    period_start: contract.signed_on,
    period_end: periodEnd,
    a_amount: a,
    b_amount: b,
    c_amount: c,
    d_amount: 0,
    e_amount: c,
    f_amount: 0,
    g_amount: c,
    h_amount: advance,
    payable_amount: c - advance,
    status: "approved",
    approved_at: clock.now(),
  }).id as string;
  const rows = createStore(data, CONSTRUCTION_TABLE.payment_line);
  for (const { amount, done, row } of written)
    rows.insert({
      payment_id: payment,
      contract_line_id: row.id,
      prev_qty: 0,
      period_qty: done,
      cum_qty: done,
      unit_price: row.unit_price,
      cum_amount: amount,
    });
  if (advance > 0)
    createStore(data, CONSTRUCTION_TABLE.payment_deduction).insert({
      payment_id: payment,
      kind: "advance_offset",
      label: "Avans mahsubu",
      amount: advance,
      note: "Programa geçişten önce mahsup edilen",
      sort_order: 0,
    });
  return { id: payment };
};

/** Takes the opening back while no other payment stands on it. */
const removeOpening = (world: ConstructionWorld, contract: string): void => {
  const { data } = world;
  needOpen(world, contract);
  const opening = readOpening(world, contract);
  if (opening === null)
    throw constructionError(
      "NOT_FOUND",
      "Bu sözleşmede önceki kümülatif girilmemiş."
    );
  if (
    data.db
      .prepare(
        `SELECT 1 FROM construction_payment
          WHERE contract_id = ? AND id <> ? AND deleted_at IS NULL`
      )
      .get(contract, opening.id) !== undefined
  )
    throw constructionError(
      "CONFLICT",
      "Sonrasında hakediş yapılmış; önceki kümülatifler değişmez."
    );
  for (const [table, column] of [
    [CONSTRUCTION_TABLE.payment_line, "payment_id"],
    [CONSTRUCTION_TABLE.payment_deduction, "payment_id"],
    [CONSTRUCTION_TABLE.payment, "id"],
  ] as const) {
    const store = createStore(data, table);
    for (const row of store.list({
      where: `${column} = ?`,
      params: [opening.id],
    }))
      store.remove(row.id as string, row.version as number);
  }
};

export { readOpening, removeOpening, writeOpening };
