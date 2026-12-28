import { formatDay } from "@handijitcom/app-kit";
import { createStore } from "@handijitcom/data/sqlite";
import { sum } from "@handijitcom/decimal";
import type { RecordService } from "@handijitcom/engine-kit";
import {
  operation,
  operationTable,
  tableRecord,
} from "@handijitcom/engine-kit/sqlite";
import type { OperationTable } from "@handijitcom/engine-kit/sqlite";
import {
  constructionError,
  dayAfter,
  EXTRA_KINDS,
  fieldErrors,
  OBJECTION,
  PAYMENT,
  RECEIPT,
} from "@handijitcom/engine-project-and-records";
import { z } from "zod";

import { needContract, needOpen } from "../contract";
import { subCompareOf, varianceOf } from "../follow";
import {
  isOwedSql,
  otherSideNameSql,
  otherSidePhoneSql,
  searchSql,
  titleSql,
} from "../firm";
import { openObjectionSql } from "../objection";
import { registerPaymentOutputs } from "../outputs/payment";
import {
  givenOf,
  keepPayment,
  keptOf,
  lastPayment,
  needPayment,
  NOTHING,
  refreshPayment,
  stopOf,
  withheldOf,
  workPayment,
} from "../payment";
import type { Given, Payment } from "../payment";
import { sheetOf } from "../payment-sheet";
import { leftSql, receiptRecord, receivedSql } from "../receipt";
import { CONSTRUCTION_TABLE } from "../schema";
import type { ConstructionWorld } from "../world";
import { paymentFinal } from "../write-lock";

/** The payment of a contract that is not approved yet; there is one at most. */
const openPayment = (
  { data: { db } }: ConstructionWorld,
  contract: string
): string | null =>
  (
    db
      .prepare(
        `SELECT id FROM construction_payment
          WHERE contract_id = ? AND status <> 'approved' AND deleted_at IS NULL`
      )
      .get(contract) as { id: string } | undefined
  )?.id ?? null;

/** The number of the payment that follows one, approved or not; null: it is the last. */
const laterThan = (
  { data: { db } }: ConstructionWorld,
  payment: string
): number | null =>
  (
    db
      .prepare(
        `SELECT MIN(q.no) AS no FROM construction_payment p JOIN construction_payment q
          ON q.contract_id = p.contract_id AND q.no > p.no AND q.deleted_at IS NULL
          WHERE p.id = ?`
      )
      .get(payment) as { no: number | null }
  ).no;

/** The columns of a payment nothing is worked out of yet. */
const EMPTY = Object.fromEntries(
  Object.entries(NOTHING).map(([name, amount]) => [`${name}_amount`, amount])
);

/** The number and the first day of a contract's next payment. */
const nextOf = (world: ConstructionWorld, contract: string) => {
  const last = lastPayment(world, contract);
  return {
    no: (last?.no ?? 0) + 1,
    period_start:
      last === null
        ? needContract(world, contract).signed_on
        : dayAfter(last.period_end, 1),
    isClosed: last?.kind === "final",
  };
};

/** Whose money is still waited for: what is to come and what is to be paid. */
const MONEY = `CASE WHEN ${leftSql("t")} > 0
        THEN CASE WHEN ${isOwedSql("k")} THEN 'payable' ELSE 'receivable' END END`;

const SIDE = `CASE WHEN ${isOwedSql("k")} THEN 'subcontract' ELSE 'ours' END`;

const paymentRecord = (world: ConstructionWorld): RecordService => {
  const { clock, data } = world;
  const service = tableRecord(data, {
    table: CONSTRUCTION_TABLE.payment,
    select: `t.contract_id AS contract, t.no AS no, t.kind AS kind,
      t.is_last_interim AS is_last_interim, t.is_opening AS is_opening,
      t.period_start AS period_start, t.period_end AS period_end, t.a_amount AS a,
      t.b_amount AS b, t.c_amount AS c, t.d_amount AS d, t.e_amount AS e, t.f_amount AS f,
      t.g_amount AS g, t.h_amount AS h, t.payable_amount AS payable, t.status AS status,
      t.approved_at AS approved_at, t.reopened AS reopened,
      ${receivedSql("t")} AS received, ${leftSql("t")} AS "left",
      ${otherSideNameSql("k")} AS party, ${otherSidePhoneSql("k")} AS phone,
      ${isOwedSql("k")} AS is_owed, ${MONEY} AS money, ${SIDE} AS side, ${titleSql("k")} AS contract_name, k.code AS contract_code,
      k.role AS contract_role,
      EXISTS (SELECT 1 FROM construction_objection o WHERE o.payment_id = t.id
        AND ${openObjectionSql("o")}) AS is_objected`,
    joins:
      "JOIN construction_contract k ON k.id = t.contract_id AND k.deleted_at IS NULL",
    booleans: ["is_last_interim", "is_opening", "is_objected", "is_owed"],
    search: searchSql("k"),
    sorts: { period_end: "t.period_end" },
    name: "t.no DESC",
    filters: {
      status: "t.status",
      contract: "t.contract_id",
      money: MONEY,
      side: SIDE,
    },
    // Nothing is waited for of a payment without `left`: it is in none of the three, so that what
    // came and what is left are the whole.
    totals: {
      payable: `CASE WHEN ${leftSql("t")} IS NOT NULL THEN t.payable_amount ELSE 0 END`,
      received: receivedSql("t"),
      left: `IFNULL(${leftSql("t")}, 0)`,
    },
    write: ({ value, previous }) => {
      const contract = needOpen(world, value("contract") as string);
      if (previous?.["status"] === "approved") throw paymentFinal();
      if (previous !== null && previous["contract"] !== contract.id)
        throw constructionError(
          "INVALID",
          "Hakediş başka bir sözleşmeye taşınamaz.",
          "contract"
        );
      const next = nextOf(world, contract.id);
      if (previous === null) {
        if (next.isClosed)
          throw constructionError(
            "CONFLICT",
            "Bu sözleşmenin kesin hakedişi yapıldı; yeni hakediş açılmaz."
          );
        if (openPayment(world, contract.id) !== null)
          throw constructionError(
            "CONFLICT",
            "Bu sözleşmenin onaylanmamış bir hakedişi var; önce onu bitirin ya da silin."
          );
      }
      const period_end = value("period_end") as string;
      const latest = dayAfter(clock.today(), 31);
      if (period_end < next.period_start || period_end > latest)
        throw constructionError(
          "INVALID",
          latest < next.period_start
            ? `Yeni dönem ${formatDay(next.period_start)} günü başlıyor; hakedişi en erken bir ay kala açılır.`
            : `Dönem sonu ${formatDay(next.period_start)} ile ${formatDay(latest)} arasında olmalı.`,
          "period_end"
        );
      const kind = value("kind") as string;
      return {
        ...(previous === null ? EMPTY : {}),
        kind,
        // The final payment takes back all that is left of the advance anyway.
        is_last_interim:
          kind === "interim" && value("is_last_interim") === true ? 1 : 0,
        period_end,
        contract_id: contract.id,
        no: next.no,
        period_start: next.period_start,
        status: previous?.["status"] ?? "draft",
      };
    },
    // It opens worked out, and is worked out again for another period.
    saved: (id) => {
      refreshPayment(world, id);
    },
    canRemove: ({ contract, id, status }) => {
      if (status === "approved") throw paymentFinal();
      needOpen(world, contract as string);
      if (needPayment(world, id).received > 0)
        throw constructionError(
          "CONFLICT",
          "Bu hakedişe para yazılmış; önce Özet sekmesinde o satırları silin."
        );
      const { count, printed } = data.db
        .prepare(
          `SELECT COUNT(*) AS count, IFNULL(MAX(is_printed), 0) AS printed
            FROM construction_objection WHERE payment_id = ? AND deleted_at IS NULL`
        )
        .get(id) as { count: number; printed: number };
      if (count > 0)
        throw constructionError(
          "CONFLICT",
          printed === 1
            ? "Bu hakedişin itiraz dilekçesi basıldı; hakediş silinemez, dönemini ya da kesintilerini değiştirin."
            : "Bu hakedişe itiraz yazılmış; önce itirazı silin."
        );
    },
  });
  return {
    ...service,
    restore: (item) => {
      const { contract, no } = data.db
        .prepare(
          "SELECT contract_id AS contract, no FROM construction_payment WHERE id = ?"
        )
        .get(item.id) as { contract: string; no: number };
      needOpen(world, contract);
      if (
        openPayment(world, contract) !== null ||
        nextOf(world, contract).no !== no
      )
        throw constructionError(
          "CONFLICT",
          "Bu sözleşmede sonradan başka bir hakediş açıldı; silinen geri alınamaz."
        );
      return service.restore(item);
    },
  };
};

const objectionRecord = (world: ConstructionWorld): RecordService => {
  const { clock, data } = world;
  return tableRecord(data, {
    table: CONSTRUCTION_TABLE.objection,
    select: `t.payment_id AS payment, t.petition_on AS petition_on, t.subject AS subject,
      t.claimed_amount AS claimed_amount, t.reason AS reason, t.closed_on AS closed_on,
      NULLIF(t.result, '') AS result, t.is_in_report AS is_in_report,
      t.is_printed AS is_printed, t.replaces_id AS replaces,
      (SELECT n.petition_on FROM construction_objection n
        WHERE n.replaces_id = t.id AND n.deleted_at IS NULL) AS replaced_on`,
    booleans: ["is_in_report", "is_printed"],
    sorts: { petition_on: "t.petition_on" },
    name: "t.created_at",
    filters: { payment: "t.payment_id" },
    write: ({ value, previous }) => {
      const payment = needPayment(world, value("payment") as string);
      if (previous !== null && previous["payment"] !== payment.id)
        throw constructionError(
          "INVALID",
          "İtiraz başka bir hakedişe taşınamaz.",
          "payment"
        );
      if (payment.is_opening || payment.status === "draft")
        throw constructionError(
          "WRONG_STATUS",
          "Önce hakedişin kontrol listesindeki eksikleri tamamlayın."
        );
      const replaces = value("replaces") as string | null;
      if (previous === null && replaces !== null) {
        const old = world.record(OBJECTION.id).get(replaces);
        if (
          old === null ||
          old["payment"] !== payment.id ||
          old["closed_on"] !== null ||
          old["replaced_on"] !== null ||
          (old["is_printed"] !== true && old["is_in_report"] !== true)
        )
          throw constructionError(
            "CONFLICT",
            "Bu dilekçenin yerine yenisi yazılamaz.",
            "replaces"
          );
      }
      const petition_on = value("petition_on") as string;
      const closed_on = value("closed_on") as string | null;
      const wrong = [
        ...(petition_on < payment.period_start || petition_on > clock.today()
          ? [
              {
                field: "petition_on",
                message:
                  "Dilekçe tarihi, dönemin başıyla bugün arasında olmalı.",
              },
            ]
          : []),
        ...(closed_on !== null &&
        (closed_on < petition_on || closed_on > clock.today())
          ? [
              {
                field: "closed_on",
                message: "Bu gün, dilekçe tarihiyle bugün arasında olmalı.",
              },
            ]
          : []),
      ];
      if (wrong.length > 0) throw fieldErrors(wrong);
      return {
        payment_id: payment.id,
        replaces_id: previous === null ? replaces : previous["replaces"],
        petition_on,
        subject: value("subject"),
        claimed_amount: value("claimed_amount"),
        reason: value("reason"),
        closed_on,
        result: value("result") ?? "",
      };
    },
  });
};

const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/u);
const one = z.object({ id: z.string() });
/**
 * What changes in a payment beside its period: a month's or an entered amount's own part over what
 * is kept of it, the deductions of the payment alone whole.
 */
const change = z.object({
  id: z.string(),
  months: z
    .array(
      z.object({
        month,
        index_month: month.optional(),
        work: z.number().int().nullable().optional(),
        is_deferred: z.boolean().optional(),
      })
    )
    .default([]),
  entered: z
    .array(z.object({ deduction: z.string(), amount: z.number().int().min(0) }))
    .default([]),
  extras: z
    .array(
      z.object({
        kind: z.enum(EXTRA_KINDS),
        label: z.string().trim().min(1, "Kesintinin adını yazın.").max(120),
        amount: z.number().int().min(1, "Tutarı yazın."),
        note: z.string().trim().max(500).default(""),
        refund_of: z.string().default(""),
      })
    )
    .max(50)
    .optional(),
});

/** What is said of a payment, with a change over it. */
const changed = (
  kept: Given,
  { entered, extras, months }: z.infer<typeof change>
): Given => {
  // A split the user writes now is of the measurements as they are now.
  const isSpread = months.some(({ work }) => work != null);
  const monthsKept = new Map(
    kept.months.map((row) => [
      row.month,
      isSpread ? { ...row, measured: null } : row,
    ])
  );
  for (const { month: of, ...said } of months) {
    const row = monthsKept.get(of);
    monthsKept.set(of, {
      month: of,
      index_month: said.index_month ?? row?.index_month ?? of,
      work: said.work === undefined ? (row?.work ?? null) : said.work,
      measured: row?.measured ?? null,
      is_deferred: said.is_deferred ?? row?.is_deferred ?? false,
    });
  }
  const amounts = new Map(
    [...kept.entered, ...entered].map((row) => [row.deduction, row])
  );
  return {
    months: [...monthsKept.values()],
    entered: [...amounts.values()],
    extras: extras ?? kept.extras,
  };
};

/** Refuses what the user wrote beside the measurements when it cannot be. */
const checkGiven = (
  world: ConstructionWorld,
  { contract }: Payment,
  { extras }: Given,
  known: readonly string[]
): void => {
  const left = new Map(
    withheldOf(world, contract).map(({ amount, label }) => [label, amount])
  );
  const labels = new Set(known);
  const wrong: { field: string; message: string }[] = [];
  extras.forEach(({ amount, kind, label, refund_of }, index) => {
    const field = `extras.${String(index)}`;
    if (labels.has(label))
      wrong.push({
        field: `${field}.label`,
        message: "Bu adla bir kesinti var; başka bir ad yazın.",
      });
    labels.add(label);
    if (kind !== "refund") return;
    const rest = (left.get(refund_of) ?? 0) - amount;
    left.set(refund_of, rest);
    if (rest < 0)
      wrong.push({
        field: `${field}.amount`,
        message: "İade, bugüne kadar kesilenden fazla olamaz.",
      });
  });
  if (wrong.length > 0) throw fieldErrors(wrong);
};

/** `payment`: what is paid of a contract period by period, and the objections to it. */
const paymentModule = (world: ConstructionWorld): OperationTable => {
  const { bridge, clock, data, operations, outputs } = world;
  const payments = createStore(data, CONSTRUCTION_TABLE.payment);
  const measurements = createStore(data, CONSTRUCTION_TABLE.measurement);
  const objections = createStore(data, CONSTRUCTION_TABLE.objection);
  const deductions = createStore(data, CONSTRUCTION_TABLE.deduction_def);
  const openObjections = data.db.prepare(
    `SELECT o.id AS id, o.version AS version FROM construction_objection o
      WHERE o.payment_id = ? AND ${openObjectionSql("o")}`
  );
  const papersOf = registerPaymentOutputs(world);
  return {
    ...bridge(PAYMENT, paymentRecord(world)),
    ...bridge(RECEIPT, receiptRecord(world)),
    ...bridge(OBJECTION, objectionRecord(world)),
    ...operationTable(operations, "payment", {
      /** What the next payment of a contract starts from. */
      "payment.next": operation({
        input: z.object({ contract: z.string() }),
        run: ({ contract }) => ({
          ...nextOf(world, contract),
          open: openPayment(world, contract),
        }),
      }),
      "payment.sheet": operation({
        input: one,
        run: ({ id }) => sheetOf(world, id),
      }),
      /**
       * Keeps an open payment as it comes out now, when what it is worked out of has changed since
       * (a measurement, an index, the contract): no step of the user's, so none to undo.
       */
      "payment.refresh": operation({
        input: one,
        write: true,
        run: ({ id }) => {
          const { contract, status } = needPayment(world, id);
          if (status === "approved") throw paymentFinal();
          needOpen(world, contract);
          refreshPayment(world, id);
          return sheetOf(world, id);
        },
      }),
      /** Changes what is said of a payment and works it out again; answers its sheet. */
      "payment.calculate": operation({
        input: change,
        undo: "Hakediş değiştirildi",
        run: ({ id, ...input }) => {
          const payment = needPayment(world, id);
          if (payment.status === "approved") throw paymentFinal();
          needOpen(world, payment.contract);
          const said = changed(givenOf(keptOf(world, id)), { id, ...input });
          const worked = workPayment(world, payment, said);
          const isSpread = input.months.some(({ work }) => work != null);
          const works = said.months.map(({ work }) => work);
          const own = worked.escalation.filter(
            ({ settles_id }) => settles_id === null
          );
          if (
            isSpread &&
            own.length > 0 &&
            works.length === own.length &&
            works.every((work) => work !== null) &&
            sum(works as number[]) !==
              sum(own.map(({ work_amount }) => work_amount))
          )
            throw constructionError(
              "INVALID",
              "Aylara yazdığınız işin toplamı, bu dönem yapılan işi tutmuyor.",
              "months",
              { total: sum(own.map(({ work_amount }) => work_amount)) }
            );
          checkGiven(
            world,
            payment,
            said,
            worked.deductions.flatMap(({ deduction_def_id, label }) =>
              deduction_def_id === null ? [] : [label]
            )
          );
          keepPayment(world, payment, worked);
          return sheetOf(world, id);
        },
      }),
      /**
       * Takes back the approval of a contract's last payment: it is worked on again, its
       * measurements can be given back and no later paper counts it. What was printed stays.
       */
      "payment.approve.reverse": operation({
        input: one,
        write: true,
        run: ({ id }) => {
          const { contract, is_opening, reopened, status, version } =
            needPayment(world, id);
          needOpen(world, contract);
          if (status !== "approved" || is_opening)
            throw constructionError(
              "WRONG_STATUS",
              "Yalnız onaylı hakedişin onayı geri alınır."
            );
          if (laterThan(world, id) !== null)
            throw constructionError(
              "CONFLICT",
              `Bu hakedişten sonra ${String(laterThan(world, id))}. hakediş açılmış; önce onu silin ya da onayını geri alın.`
            );
          world.reopen(id, () => {
            payments.update(id, version, {
              status: "calculated",
              approved_at: null,
              reopened: reopened + 1,
            });
          });
          for (const column of ["payment_id", "sub_payment_id"] as const)
            for (const row of measurements.list({
              where: `${column} = ?`,
              params: [id],
            }))
              measurements.update(
                row["id"] as string,
                row["version"] as number,
                {
                  [column]: null,
                }
              );
          for (const row of objections.list({
            where: "payment_id = ? AND is_in_report = 1",
            params: [id],
          }))
            objections.update(row["id"] as string, row["version"] as number, {
              is_in_report: 0,
            });
          refreshPayment(world, id);
          return {};
        },
      }),
      /**
       * Closes a payment for good: worked out as it is now, its measurements paid and its papers
       * kept as they are. A rate used for the first time is confirmed with it.
       */
      "payment.approve": operation({
        input: one.extend({
          /** What the user was shown to be paid; another amount now is not approved unseen. */
          payable: z.number().int().optional(),
          /** The user looked at the rates nobody had confirmed. */
          isDeductionsConfirmed: z.boolean().default(false),
        }),
        write: true,
        run: ({ id, isDeductionsConfirmed, payable }) => {
          const { contract, status } = needPayment(world, id);
          if (status === "approved") throw paymentFinal();
          needOpen(world, contract);
          const worked = refreshPayment(world, id);
          const payment = needPayment(world, id);
          const stop = stopOf(worked);
          if (stop !== undefined)
            throw constructionError("BLOCKED", stop.text, undefined, {
              reason: stop.code,
            });
          if (payable !== undefined && payable !== worked.totals.payable)
            throw constructionError(
              "BLOCKED",
              "Ödenecek tutar değişti; yeni tutara bakıp onaylayın."
            );
          if (worked.unconfirmed.length > 0 && !isDeductionsConfirmed)
            throw constructionError(
              "BLOCKED",
              "Kesinti oranları ilk kez kullanılıyor; oranlara bakıp onaylayın.",
              undefined,
              { reason: "deductions" }
            );
          for (const row of worked.unconfirmed) {
            const { version } = deductions.require(row.id);
            deductions.update(row.id, version as number, {
              confirmed_at: clock.now(),
            });
          }
          for (const { measurements: entries } of worked.ledger)
            for (const entry of entries) {
              if (entry.is_paid) continue;
              const row = measurements.require(entry.id);
              measurements.update(entry.id, row["version"] as number, {
                [row["contract_id"] === payment.contract
                  ? "payment_id"
                  : "sub_payment_id"]: id,
              });
            }
          payments.update(id, payment.version, {
            status: "approved",
            approved_at: clock.now(),
            is_awaited: 1,
          });
          for (const row of openObjections.all(id) as {
            id: string;
            version: number;
          }[])
            objections.update(row.id, row.version, { is_in_report: 1 });
          for (const output of papersOf(id))
            outputs.render({ output, record: id });
          return {};
        },
      }),
      /** The petition went to the printer or a PDF: it is kept as it is from then on. */
      "payment.petitionPrinted": operation({
        input: one,
        run: ({ id }) => {
          const row = objections.require(id);
          if (row["is_printed"] === 1) return {};
          objections.update(id, row["version"] as number, { is_printed: 1 });
          outputs.render({ output: "objection", record: id });
          return {};
        },
      }),
      /** What the subcontracts made of a main contract's lines, beside its own. */
      "payment.subCompare": operation({
        input: z.object({
          contract: z.string(),
          until: z.iso.date().optional(),
        }),
        run: ({ contract, until }) =>
          subCompareOf(world, contract, until ?? clock.today()),
      }),
      "payment.scheduleVariance": operation({
        input: z.object({ contract: z.string() }),
        run: ({ contract }) => varianceOf(world, contract, clock.today()),
      }),
    }),
  };
};

export { paymentModule };
