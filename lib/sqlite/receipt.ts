import { formatDay, formatMoney } from "@handijitcom/app-kit";
import type { RecordService } from "@handijitcom/engine-kit";
import { tableRecord } from "@handijitcom/engine-kit/sqlite";
import { constructionError } from "@handijitcom/engine-project-and-records";

import { needPayment } from "./payment";
import { CONSTRUCTION_TABLE } from "./schema";
import type { ConstructionWorld } from "./world";

/** What came of a payment, or was paid for it. */
const receivedSql = (alias: string): string =>
  `(SELECT IFNULL(SUM(r.amount), 0) FROM construction_payment_receipt r
    WHERE r.payment_id = ${alias}.id AND r.deleted_at IS NULL)`;
/**
 * What is still to come of an approved payment. Null for one nothing is waited for: one of before
 * the program, or approved by a release that kept no money, until money is written into it.
 */
const leftSql = (alias: string): string =>
  `CASE WHEN ${alias}.status = 'approved' AND ${alias}.is_opening = 0
      AND (${alias}.is_awaited = 1 OR ${receivedSql(alias)} > 0)
    THEN ${alias}.payable_amount - ${receivedSql(alias)} END`;

/** The word a yes to more money than is left is answered with. */
const MORE_THAN_LEFT = "over_payment";

/**
 * `payment.receipt`: the money of an approved payment, written, corrected and removed at any time,
 * after the contract is closed too. More than is left is asked about, never refused.
 */
const receiptRecord = (world: ConstructionWorld): RecordService => {
  const { clock, data } = world;
  const service = tableRecord(data, {
    table: CONSTRUCTION_TABLE.payment_receipt,
    select: `t.payment_id AS payment, t.amount AS amount, t.received_on AS received_on,
      NULLIF(t.note, '') AS note`,
    joins: "JOIN construction_payment p ON p.id = t.payment_id",
    sorts: { received_on: "t.received_on" },
    name: "t.created_at",
    filters: { payment: "t.payment_id" },
    write: ({ value, previous }) => {
      const payment = needPayment(world, value("payment") as string);
      if (previous !== null && previous["payment"] !== payment.id)
        throw constructionError(
          "INVALID",
          "Para başka bir hakedişe taşınamaz; silip orada yazın.",
          "payment"
        );
      if (payment.status !== "approved" || payment.is_opening)
        throw constructionError(
          "WRONG_STATUS",
          "Para yalnız onaylı hakedişe yazılır."
        );
      const received_on = value("received_on") as string | null;
      if (received_on !== null && received_on > clock.today())
        throw constructionError(
          "INVALID",
          `Bugünden (${formatDay(clock.today())}) sonraki bir gün yazılamaz.`,
          "received_on"
        );
      return {
        payment_id: payment.id,
        amount: value("amount"),
        received_on,
        note: value("note") ?? "",
      };
    },
  });
  return {
    ...service,
    asks: true,
    save: (save, previous) => {
      const before = (previous?.["amount"] ?? 0) as number;
      const amount = (save.values["amount"] ?? before) as number;
      const { is_owed, payable, received } = needPayment(
        world,
        (save.values["payment"] ?? previous?.["payment"]) as string
      );
      const left = payable - received + before;
      if (
        amount > before &&
        amount > left &&
        save.accept?.includes(MORE_THAN_LEFT) !== true
      )
        throw constructionError(
          "CONFLICT",
          `Bu hakedişten kalan ${formatMoney(Math.max(left, 0) as never)}, yazdığınız ${formatMoney(amount as never)}. ${is_owed ? "Fazla mı ödediniz" : "Fazla mı geldi"}?`,
          "amount",
          { accept: MORE_THAN_LEFT, field: "amount" }
        );
      return service.save(save, previous);
    },
  };
};

export { leftSql, receiptRecord, receivedSql };
