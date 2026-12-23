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
} from "@handijitcom/engine-project-and-records";
import { z } from "zod";

import { needContract, needOpen } from "../contract";
import { subCompareOf, varianceOf } from "../follow";
import { searchSql, titleSql } from "../firm";
import { openObjectionSql } from "../objection";
import { registerPaymentOutputs } from "../outputs/payment";
import {
  givenOf,
  isCurrent,
  keepPayment,
  keptOf,
  lastPayment,
  needPayment,
  withheldOf,
  workPayment,
} from "../payment";
import type { Given, Payment } from "../payment";
import { sheetOf } from "../payment-sheet";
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

/** A payment nothing is worked out of yet. */
const NOTHING = Object.fromEntries(
  ["a", "b", "c", "d", "e", "f", "g", "h", "payable"].map((name) => [
    `${name}_amount`,
    0,
  ])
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

const paymentRecord = (world: ConstructionWorld): RecordService => {
  const { clock, data } = world;
  const service = tableRecord(data, {
    table: CONSTRUCTION_TABLE.payment,
    select: `t.contract_id AS contract, t.no AS no, t.kind AS kind,
      t.is_last_interim AS is_last_interim, t.is_opening AS is_opening,
      t.period_start AS period_start, t.period_end AS period_end, t.a_amount AS a,
      t.b_amount AS b, t.c_amount AS c, t.d_amount AS d, t.e_amount AS e, t.f_amount AS f,
      t.g_amount AS g, t.h_amount AS h, t.payable_amount AS payable, t.status AS status,
      t.approved_at AS approved_at, ${titleSql("k")} AS contract_name, k.code AS contract_code,
      k.role AS contract_role,
      EXISTS (SELECT 1 FROM construction_objection o WHERE o.payment_id = t.id
        AND ${openObjectionSql("o")}) AS is_objected`,
    joins:
      "JOIN construction_contract k ON k.id = t.contract_id AND k.deleted_at IS NULL",
    booleans: ["is_last_interim", "is_opening", "is_objected"],
    search: searchSql("k"),
    sorts: { period_end: "t.period_end" },
    name: "t.no DESC",
    filters: { status: "t.status", contract: "t.contract_id" },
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
      if (
        period_end < next.period_start ||
        period_end > dayAfter(clock.today(), 31)
      )
        throw constructionError(
          "INVALID",
          "Dönem sonu, dönemin başından önce ya da bir aydan ileri olamaz.",
          "period_end"
        );
      const kind = value("kind") as string;
      const said = {
        kind,
        // The final payment takes back all that is left of the advance anyway.
        is_last_interim:
          kind === "interim" && value("is_last_interim") === true ? 1 : 0,
        period_end,
      };
      return {
        ...(previous === null ? NOTHING : {}),
        ...said,
        contract_id: contract.id,
        no: next.no,
        period_start: next.period_start,
        // What was worked out is of the period it was worked out for.
        status:
          previous !== null &&
          previous["kind"] === said.kind &&
          previous["is_last_interim"] === (said.is_last_interim === 1) &&
          previous["period_end"] === period_end
            ? previous["status"]
            : "draft",
      };
    },
    canRemove: ({ contract, id, status }) => {
      if (status === "approved") throw paymentFinal();
      needOpen(world, contract as string);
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
            ? "Bu hakedişin itiraz dilekçesi basıldı; hakediş silinemez, değiştirip yeniden hesaplayın."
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
          "İtiraz, hesaplanmış bir hakedişe yazılır."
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
const given = z.object({
  months: z
    .array(
      z.object({
        month,
        index_month: month,
        work: z.number().int().nullable(),
        is_deferred: z.boolean(),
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
        note: z.string().trim().min(1, "Nedenini yazın.").max(500),
        refund_of: z.string().default(""),
      })
    )
    .max(50)
    .default([]),
});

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
  const openObjections = data.db.prepare(
    `SELECT o.id AS id, o.version AS version FROM construction_objection o
      WHERE o.payment_id = ? AND ${openObjectionSql("o")}`
  );
  const papersOf = registerPaymentOutputs(world);
  return {
    ...bridge(PAYMENT, paymentRecord(world)),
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
        input: one.extend({ given: given.optional() }),
        run: ({ id, given: typed }) => sheetOf(world, id, typed),
      }),
      "payment.calculate": operation({
        input: one.extend(given.shape),
        undo: "Hakediş hesaplandı",
        run: ({ id, ...said }) => {
          const payment = needPayment(world, id);
          if (payment.status === "approved") throw paymentFinal();
          needOpen(world, payment.contract);
          const worked = workPayment(world, payment, said);
          const works = said.months.map(({ work }) => work);
          const own = worked.escalation.filter(
            ({ settles_id }) => settles_id === null
          );
          if (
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
          const stop = worked.checks.find(({ level }) => level === "error");
          if (stop !== undefined)
            throw constructionError("INVALID", stop.text, undefined, {
              reason: stop.code,
            });
          keepPayment(world, payment, worked);
          return {};
        },
      }),
      /** Closes a payment for good: its measurements are paid and its papers kept as they are. */
      "payment.approve": operation({
        input: one,
        write: true,
        run: ({ id }) => {
          const payment = needPayment(world, id);
          if (payment.status === "approved") throw paymentFinal();
          needOpen(world, payment.contract);
          if (payment.status === "draft")
            throw constructionError(
              "WRONG_STATUS",
              "Önce hakedişi hesaplayın."
            );
          const worked = workPayment(
            world,
            payment,
            givenOf(keptOf(world, id))
          );
          if (
            !isCurrent(world, payment, worked) ||
            worked.checks.some(({ level }) => level === "error")
          )
            throw constructionError(
              "BLOCKED",
              "Hesaplandıktan sonra ataşman, sözleşme ya da endeks değişti; hakedişi yeniden hesaplayın."
            );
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
