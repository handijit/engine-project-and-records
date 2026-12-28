import { createSequences, createStore } from "@handijitcom/data/sqlite";
import { uniqueKey } from "@handijitcom/data";
import { sum } from "@handijitcom/decimal";
import { EngineError } from "@handijitcom/engine-kit";
import type {
  RecordService,
  RecordServiceRow,
  Refusal,
} from "@handijitcom/engine-kit";
import {
  operation,
  operationTable,
  replaceChildren,
  tableRecord,
} from "@handijitcom/engine-kit/sqlite";
import type { OperationTable } from "@handijitcom/engine-kit/sqlite";
import {
  constructionError,
  CONTRACT,
  CONTRACT_LINE,
  CONTRACT_STATES,
  dayAfter,
  DEDUCTION,
  DEDUCTION_TEMPLATE,
  DEDUCTION_TEMPLATES,
  deductionsFor,
  fieldErrors,
  isShared,
  monthText,
  readMonth,
  templateFor,
} from "@handijitcom/engine-project-and-records";
import type {
  Coefficient,
  Deduction,
  DeductionContract,
  ScheduleMonth,
} from "@handijitcom/engine-project-and-records";
import { z } from "zod";

import {
  doerSql,
  isOwedSql,
  otherSideNameSql,
  otherSidePhoneSql,
  searchSql,
  titleSql,
} from "../firm";
import { leftSql, receivedSql } from "../receipt";
import { isPaid, needContract, needOpen } from "../contract";
import type { Contract } from "../contract";
import {
  contractLineRecord,
  contractLines,
  recountLines,
} from "../contract-lines";
import { readOpening, removeOpening, writeOpening } from "../opening";
import { EVER, ledgerOf } from "../ledger";
import { advanceTaken } from "../payment";
import { CONSTRUCTION_TABLE } from "../schema";
import { transferEstimate } from "./estimate";
import { isTaken } from "../words";
import type { ConstructionWorld } from "../world";

const WHOLE = 1_000_000;

type DeductionRow = Deduction & {
  readonly id: string;
  readonly version: number;
  readonly confirmed_at: string | null;
};
const deductionsOf = (
  { data: { db } }: ConstructionWorld,
  contract: string
): readonly DeductionRow[] =>
  db
    .prepare(
      `SELECT id, version, kind, label, base, rate, basis, confirmed_at
        FROM construction_deduction_def WHERE contract_id = ? AND deleted_at IS NULL
        ORDER BY sort_order, id`
    )
    .all(contract) as DeductionRow[];

/** The advance's offset as the contract says it (Pct2 as a share). */
const offsetOf = (contract: Contract): Deduction | null =>
  contract.advance_amount > 0
    ? {
        kind: "advance_offset",
        label: "Avans mahsubu",
        base: "period_work",
        // A contract with an advance has its rate (the record's own rule).
        rate: (contract.advance_recovery_rate as number) * 100,
        basis: "Sözleşmedeki avans mahsup oranı",
      }
    : null;

/** Keeps the offset's row the same as the contract's terms; a new rate waits for its approval. */
const syncOffset = (world: ConstructionWorld, contract: Contract): void => {
  const store = createStore(world.data, CONSTRUCTION_TABLE.deduction_def);
  const row = deductionsOf(world, contract.id).find(
    ({ kind }) => kind === "advance_offset"
  );
  const offset = offsetOf(contract);
  if (row === undefined) {
    const known = deductionsOf(world, contract.id).length;
    // A contract nobody gave its deductions yet gets it with the template.
    if (offset !== null && known > 0)
      store.insert({
        ...offset,
        contract_id: contract.id,
        sort_order: known,
        confirmed_at: null,
      });
  } else if (offset === null) store.remove(row.id, row.version);
  else if (offset.rate !== row.rate)
    store.update(row.id, row.version, {
      rate: offset.rate,
      confirmed_at: null,
    });
};

const PAID = `FROM construction_payment p
  WHERE p.contract_id = t.id AND p.deleted_at IS NULL`;

/** The last day of the last month that is over; a month's own last day ends it. */
const monthEnd = (today: string): string => {
  const next = dayAfter(today, 1);
  return next.endsWith("-01") ? today : dayAfter(`${today.slice(0, 7)}-01`, -1);
};

/** Why a contract cannot be removed; null when it can. */
const whyKept = (
  { data: { db } }: ConstructionWorld,
  id: string
): string | null =>
  (
    [
      [
        "construction_payment WHERE contract_id = ?1",
        "Hakedişi olan sözleşme silinemez; önce hakedişlerini silin.",
      ],
      [
        "construction_measurement WHERE (contract_id = ?1 OR subcontract_id = ?1)",
        "Ataşmanı olan sözleşme silinemez.",
      ],
      [
        "construction_contract WHERE parent_contract_id = ?1",
        "Bu sözleşmeye bağlı taşeron sözleşmesi var; önce onu silin.",
      ],
    ] as const
  ).find(
    ([rows]) =>
      db.prepare(`SELECT 1 FROM ${rows} AND deleted_at IS NULL`).get(id) !==
      undefined
  )?.[1] ?? null;

const contractRecord = (world: ConstructionWorld): RecordService => {
  const { clock, data } = world;
  const sequences = createSequences(data);
  const estimates = createStore(data, CONSTRUCTION_TABLE.estimate);
  /** The estimate a contract's lines came from goes back to work with the contract's removal. */
  const setEstimate = (id: unknown, from: string, status: string): void => {
    const row = typeof id === "string" ? estimates.get(id) : null;
    if (row?.["status"] === from)
      estimates.update(row["id"] as string, row["version"] as number, {
        status,
      });
  };
  const service = tableRecord(data, {
    table: CONSTRUCTION_TABLE.contract,
    select: `t.code AS code, t.name AS name, t.role AS role, t.parent_contract_id AS parent,
      t.employer_id AS employer, t.contractor_id AS contractor,
      ${titleSql("t")} AS title,
      CASE WHEN t.role = 'subcontract' THEN ${doerSql("t")} END AS doer, t.kind AS kind,
      t.is_public AS is_public, NULLIF(t.contract_no, '') AS contract_no,
      NULLIF(t.tender_no, '') AS tender_no, t.announced_on AS announced_on,
      t.tender_date AS tender_date, t.signed_on AS signed_on,
      t.site_handover_on AS site_handover_on, t.end_on AS end_on,
      t.extension_days AS extension_days, t.amount AS amount, t.vat_rate AS vat_rate,
      t.advance_amount AS advance_amount, t.advance_recovery_rate AS advance_recovery_rate,
      t.performance_bond_amount AS performance_bond_amount, t.overhead_rate AS overhead_rate,
      t.price_escalation AS price_escalation, t.escalation_b AS escalation_b,
      t.base_index_month AS base_index_month, NULLIF(t.prepared_by, '') AS prepared_by,
      NULLIF(t.checked_by, '') AS checked_by, NULLIF(t.approved_by, '') AS approved_by,
      t.status AS status, t.status_on AS status_on, t.estimate_id AS estimate_id,
      (SELECT COUNT(*) FROM construction_contract_line l
        WHERE l.contract_id = t.id AND l.deleted_at IS NULL) AS line_count,
      (SELECT IFNULL(SUM(l.amount), 0) FROM construction_contract_line l
        WHERE l.contract_id = t.id AND l.deleted_at IS NULL) AS line_total,
      (SELECT IFNULL(MAX(p.a_amount), 0) ${PAID} AND p.status = 'approved'
        AND p.no = (SELECT MAX(q.no) FROM construction_payment q WHERE q.contract_id = t.id
          AND q.deleted_at IS NULL AND q.status = 'approved')) AS done_amount,
      (SELECT MAX(p.no) ${PAID}) AS last_payment,
      (SELECT MAX(p.period_end) ${PAID}) AS paid_until,
      ${otherSideNameSql("t")} AS party, ${otherSidePhoneSql("t")} AS phone,
      ${isOwedSql("t")} AS is_owed,
      (SELECT IFNULL(SUM(${receivedSql("p")}), 0) ${PAID}) AS received,
      (SELECT SUM(${leftSql("p")}) ${PAID}) AS "left",
      EXISTS (SELECT 1 ${PAID} AND (p.status <> 'approved' OR p.kind = 'final')) AS has_no_next,
      (SELECT MIN(day) FROM (SELECT MIN(m.measured_on) AS day FROM construction_measurement m
          WHERE m.contract_id = t.id AND m.payment_id IS NULL AND m.deleted_at IS NULL
        UNION ALL SELECT MIN(m.measured_on) FROM construction_measurement m
          WHERE m.subcontract_id = t.id AND m.sub_payment_id IS NULL AND m.deleted_at IS NULL
      )) AS unpaid_from`,
    booleans: ["is_public", "price_escalation", "is_owed"],
    read: ({
      base_index_month,
      end_on,
      extension_days,
      has_no_next,
      paid_until,
      signed_on,
      status,
      unpaid_from,
    }) => ({
      // A month is over with work in it that no payment has.
      is_payment_due:
        (status === "active" || status === "provisional_accepted") &&
        has_no_next === 0 &&
        unpaid_from !== null &&
        (unpaid_from as string) <= monthEnd(clock.today()) &&
        ((paid_until ?? signed_on) as string) < monthEnd(clock.today()),
      due_on:
        end_on === null
          ? null
          : dayAfter(end_on as string, extension_days as number),
      base_index_month:
        base_index_month === null
          ? null
          : monthText(base_index_month as string),
    }),
    sorts: { code: "t.code_key" },
    name: "t.code_key",
    search: searchSql("t"),
    keys: { code: "code_key" },
    filters: {
      status: "t.status",
      role: "t.role",
      parent: "t.parent_contract_id",
    },
    write: ({ value, previous }) => {
      if (previous !== null) needOpen(world, previous.id);
      const parent = value("parent") as string | null;
      const role = value("role") as string;
      if (role === "subcontract") {
        if (previous?.id === parent)
          throw constructionError(
            "INVALID",
            "Sözleşme kendisine bağlanamaz.",
            "parent"
          );
        if (needContract(world, parent as string).role !== "main")
          throw constructionError(
            "INVALID",
            "Taşeron sözleşmesi bir ana sözleşmeye bağlanır.",
            "parent"
          );
      }
      if (previous !== null) {
        const has = previous["line_count"] !== 0;
        for (const [field, message] of [
          ["kind", "Kalemi olan sözleşmenin bedel türü değişmez."],
          ["role", "Kalemi olan sözleşme ana ya da taşeron yapılamaz."],
          ["parent", "Kalemi olan taşeronun ana sözleşmesi değişmez."],
        ] as const)
          if (has && previous[field] !== value(field))
            throw constructionError("CONFLICT", message, field);
        if (
          previous["kind"] === "lump_sum" &&
          previous["amount"] !== value("amount") &&
          isPaid(world, previous.id)
        )
          throw constructionError(
            "CONFLICT",
            "Onaylı hakedişi olan götürü sözleşmenin bedeli değişmez; artışı iş artışı kalemi olarak yazın.",
            "amount"
          );
        const taken = advanceTaken(world, previous.id);
        if ((value("advance_amount") as number) < taken)
          throw constructionError(
            "CONFLICT",
            "Avans, bugüne kadar mahsup edilenden az olamaz.",
            "advance_amount"
          );
      }
      const base = value("base_index_month") as string | null;
      const month = base === null ? null : readMonth(base);
      if (base !== null && month === null)
        throw constructionError(
          "INVALID",
          "Ayı 11.2026 gibi yazın.",
          "base_index_month"
        );
      const code =
        (previous?.["code"] as string | undefined) ??
        sequences.next("construction.contract", { prefix: "SZL-", width: 6 })
          .text;
      const own = Object.fromEntries(
        [
          "name",
          "kind",
          "announced_on",
          "tender_date",
          "signed_on",
          "site_handover_on",
          "end_on",
          "amount",
          "vat_rate",
          "advance_recovery_rate",
          "overhead_rate",
          "escalation_b",
        ].map((field) => [field, value(field)])
      );
      const texts = Object.fromEntries(
        [
          "contract_no",
          "tender_no",
          "prepared_by",
          "checked_by",
          "approved_by",
        ].map((field) => [field, value(field) ?? ""])
      );
      return {
        ...own,
        ...texts,
        code,
        code_key: uniqueKey(code),
        role,
        parent_contract_id: role === "main" ? null : parent,
        employer_id: value("employer"),
        contractor_id: value("contractor"),
        is_public: value("is_public") === true ? 1 : 0,
        price_escalation: value("price_escalation") === true ? 1 : 0,
        extension_days: value("extension_days") ?? 0,
        advance_amount: value("advance_amount") ?? 0,
        performance_bond_amount: value("performance_bond_amount") ?? 0,
        base_index_month: month,
        status: previous?.["status"] ?? "active",
        status_on: previous?.["status_on"] ?? null,
        estimate_id: previous?.["estimate_id"] ?? null,
      };
    },
    saved: (id) => {
      const contract = needContract(world, id);
      if (contract.kind === "lump_sum") recountLines(world, contract);
      syncOffset(world, contract);
    },
    canRemove: ({ id }) => {
      const why = whyKept(world, id);
      if (why !== null) throw constructionError("CONFLICT", why);
    },
    removed: ({ estimate_id }) => {
      setEstimate(estimate_id, "transferred", "draft");
    },
  });
  return {
    ...service,
    restore: (item) => {
      const { parent } = data.db
        .prepare(
          "SELECT parent_contract_id AS parent FROM construction_contract WHERE id = ?"
        )
        .get(item.id) as { parent: string | null };
      if (parent !== null && service.get(parent) === null)
        throw constructionError(
          "CONFLICT",
          "Bu taşeronun ana sözleşmesi silindi; önce onu geri alın."
        );
      const row = service.restore(item);
      setEstimate(row["estimate_id"], "draft", "transferred");
      return row;
    },
  };
};

const templateRecord = ({ data }: ConstructionWorld): RecordService =>
  tableRecord(data, {
    table: CONSTRUCTION_TABLE.deduction_template,
    select: `t.template AS template, t.kind AS kind, t.label AS label, t.base AS base,
      t.rate AS rate, NULLIF(t.basis, '') AS basis, t.sort_order AS sort_order`,
    sorts: { template: "t.template" },
    name: "t.sort_order",
    filters: { template: "t.template" },
    write: ({ value, previous }) => {
      const template = value("template") as string;
      const label = value("label") as string;
      if (
        isTaken(
          data,
          "construction_deduction_template",
          "template = ? AND label = ?",
          [template, label],
          previous?.id
        )
      )
        throw constructionError(
          "CONFLICT",
          "Bu şablonda bu adla bir kesinti var.",
          "label"
        );
      return {
        template,
        label,
        kind: value("kind"),
        base: value("base"),
        rate: value("base") === "manual" ? null : value("rate"),
        basis: value("basis") ?? "",
        sort_order:
          previous?.["sort_order"] ??
          (
            data.db
              .prepare(
                `SELECT IFNULL(MAX(sort_order), -1) + 1 AS next
                  FROM construction_deduction_template WHERE template = ?`
              )
              .get(template) as { next: number }
          ).next,
      };
    },
  });

const deductionRecord = (world: ConstructionWorld): RecordService => {
  const { data } = world;
  return tableRecord(data, {
    table: CONSTRUCTION_TABLE.deduction_def,
    select: `t.contract_id AS contract, t.kind AS kind, t.label AS label, t.base AS base,
      t.rate AS rate, NULLIF(t.basis, '') AS basis, t.sort_order AS sort_order,
      t.confirmed_at IS NOT NULL AS is_confirmed, t.confirmed_at AS confirmed_at`,
    joins:
      "JOIN construction_contract k ON k.id = t.contract_id AND k.deleted_at IS NULL",
    booleans: ["is_confirmed"],
    sorts: { label: "t.label" },
    name: "t.sort_order",
    filters: { contract: "t.contract_id" },
    write: ({ value, previous }) => {
      const contract = needOpen(world, value("contract") as string);
      const label = value("label") as string;
      if (
        isTaken(
          data,
          "construction_deduction_def",
          "contract_id = ? AND label = ?",
          [contract.id, label],
          previous?.id
        )
      )
        throw constructionError(
          "CONFLICT",
          "Bu sözleşmede bu adla bir kesinti var.",
          "label"
        );
      if (value("kind") === "refund")
        throw constructionError(
          "INVALID",
          "Kesinti iadesi sözleşmede değil, yapıldığı hakedişte yazılır.",
          "kind"
        );
      const next = {
        kind: value("kind"),
        base: value("base"),
        rate: value("base") === "manual" ? null : value("rate"),
      };
      if (
        [previous?.["kind"], next.kind].includes("advance_offset") &&
        (["kind", "base", "rate"] as const).some(
          (field) => previous?.[field] !== next[field]
        )
      )
        throw constructionError(
          "INVALID",
          "Avans mahsubu sözleşmenin avans bilgilerinden gelir; orada değiştirin.",
          "rate"
        );
      return {
        ...next,
        contract_id: contract.id,
        label,
        basis: value("basis") ?? "",
        sort_order:
          previous?.["sort_order"] ?? deductionsOf(world, contract.id).length,
        // What is taken of what changed: the user looks at it again.
        confirmed_at:
          previous !== null &&
          (["kind", "base", "rate"] as const).every(
            (field) => previous[field] === next[field]
          )
            ? previous["confirmed_at"]
            : null,
      };
    },
    canRemove: ({ contract, kind }) => {
      needOpen(world, contract as string);
      if (kind === "advance_offset")
        throw constructionError(
          "CONFLICT",
          "Avans mahsubu, sözleşmede avans oldukça kalır."
        );
    },
  });
};

const monthsOf = (
  { data: { db } }: ConstructionWorld,
  contract: string
): readonly ScheduleMonth[] =>
  db
    .prepare(
      `SELECT month, planned_amount FROM construction_schedule
        WHERE contract_id = ? AND deleted_at IS NULL ORDER BY month`
    )
    .all(contract) as ScheduleMonth[];
const coefficientsOf = (
  { data: { db } }: ConstructionWorld,
  contract: string
): readonly Coefficient[] =>
  db
    .prepare(
      `SELECT symbol, index_name, coef FROM construction_escalation_coef
        WHERE contract_id = ? AND deleted_at IS NULL ORDER BY sort_order`
    )
    .all(contract) as Coefficient[];

const doubled = (values: readonly string[]): readonly number[] =>
  values.flatMap((value, index) =>
    values.indexOf(value) < index ? [index] : []
  );

const asked = z.object({ contract: z.string() });
const amount = z.number().int().min(0);

const templateId = z.enum(
  DEDUCTION_TEMPLATES.map(({ value }) => value) as [string, ...string[]]
);

/** Gives a contract the deductions of a template it does not have yet; answers how many. */
const applyTemplate = (
  world: ConstructionWorld,
  id: string,
  template: string
): number => {
  const { data } = world;
  const deductions = createStore(data, CONSTRUCTION_TABLE.deduction_def);
  const contract = needOpen(world, id);
  const known = deductionsOf(world, id);
  const offered = deductionsFor(
    contract as unknown as DeductionContract,
    data.db
      .prepare(
        `SELECT kind, label, base, rate, basis FROM construction_deduction_template
                  WHERE template = ? AND deleted_at IS NULL ORDER BY sort_order`
      )
      .all(template) as Deduction[]
  );
  const offset = offsetOf(contract);
  const added = [...offered, ...(offset === null ? [] : [offset])].filter(
    ({ kind, label }) =>
      !known.some(
        (row) => row.label === label || (row.kind === kind && kind !== "other")
      )
  );
  added.forEach((row, index) =>
    deductions.insert({
      ...row,
      contract_id: id,
      sort_order: known.length + index,
      confirmed_at: null,
    })
  );
  return added.length;
};

/** `contract`: the contracts with their lines, deductions, escalation, schedule and opening. */
const contractModule = (world: ConstructionWorld): OperationTable => {
  const { bridge, data, operations } = world;
  const contracts = createStore(data, CONSTRUCTION_TABLE.contract);
  const contractOps = bridge(CONTRACT, contractRecord(world));
  return {
    ...bridge(DEDUCTION_TEMPLATE, templateRecord(world)),
    ...contractOps,
    ...bridge(CONTRACT_LINE, contractLineRecord(world)),
    ...bridge(DEDUCTION, deductionRecord(world)),
    ...operationTable(operations, "contract", {
      "contract.sheet": operation({
        input: asked,
        run: ({ contract }) =>
          contractLines(world, needContract(world, contract).id),
      }),
      /** What a contract is paid by, beside its lines. */
      "contract.terms": operation({
        input: asked,
        run: ({ contract: id }) => {
          const contract = needContract(world, id);
          return {
            template: templateFor(contract as unknown as DeductionContract),
            coefficients: coefficientsOf(world, id),
            schedule: monthsOf(world, id),
            kept: whyKept(world, id),
            /** The lines more is made of than their quantity says. */
            over: ledgerOf(world, id, EVER)
              .filter(
                (line) =>
                  !isShared(contract, line) && line.cum > line.contract_qty
              )
              .map(({ code }) => code),
            weight: (
              data.db
                .prepare(
                  `SELECT IFNULL(SUM(weight), 0) AS weight FROM construction_contract_line
                    WHERE contract_id = ? AND is_addition = 0 AND deleted_at IS NULL`
                )
                .get(id) as { weight: number }
            ).weight,
          };
        },
      }),
      "contract.status": operation({
        input: asked.extend({
          status: z.enum(
            CONTRACT_STATES.map(({ value }) => value) as [string, ...string[]]
          ),
          on: z.iso.date(),
        }),
        undo: "Sözleşmenin durumu değişti",
        run: ({ contract, on, status }) => {
          const { signed_on, version } = needContract(world, contract);
          if (on < signed_on)
            throw constructionError(
              "INVALID",
              "Tarih, imza tarihinden önce olamaz.",
              "on"
            );
          contracts.update(contract, version, { status, status_on: on });
          return {};
        },
      }),
      /**
       * Opens a contract whole: its record, the works of the estimate it is made out of and the
       * deductions of its template, or none of them.
       */
      "contract.open": operation({
        input: z.object({
          contract: z.record(z.string(), z.unknown()),
          estimate: z.string().optional(),
          template: templateId.optional(),
        }),
        undo: "Sözleşme açıldı",
        run: ({ contract: values, estimate, template }) => {
          const made = contractOps[`${CONTRACT.channel}:save`]?.(values) as
            { readonly ok: true; readonly row: RecordServiceRow } | Refusal;
          if (!made.ok)
            throw new EngineError(made.message, made.code, {
              fields: made.fields,
              details: made.details,
            });
          const { id } = made.row;
          if (estimate !== undefined) transferEstimate(world, estimate, id);
          if (template !== undefined) applyTemplate(world, id, template);
          return needContract(world, id);
        },
      }),
      "contract.applyDeductionTemplate": operation({
        input: asked.extend({ template: templateId }),
        undo: "Kesinti şablonu uygulandı",
        run: ({ contract, template }) => ({
          added: applyTemplate(world, contract, template),
        }),
      }),
      "contract.saveCoefficients": operation({
        input: asked.extend({
          rows: z.array(
            z.object({
              symbol: z.string().trim().min(1).max(10),
              index_name: z.string().trim().min(1).max(200),
              coef: z.number().int().min(1).max(WHOLE),
            })
          ),
        }),
        undo: "Fiyat farkı katsayıları kaydedildi",
        run: ({ contract, rows }) => {
          needOpen(world, contract);
          const twice = doubled(rows.map(({ symbol }) => symbol));
          if (twice.length > 0)
            throw fieldErrors(
              twice.map((index) => ({
                field: `rows.${String(index)}.symbol`,
                message: "Bu simge iki kez yazılmış.",
              }))
            );
          if (rows.length > 0 && sum(rows.map(({ coef }) => coef)) !== WHOLE)
            throw constructionError(
              "INVALID",
              "Katsayıların toplamı 1 olmalı.",
              "rows"
            );
          replaceChildren(
            data,
            CONSTRUCTION_TABLE.escalation_coef,
            { contract_id: contract },
            ["symbol"],
            rows.map((row, sort_order) => ({ ...row, sort_order }))
          );
          return {};
        },
      }),
      "contract.saveSchedule": operation({
        input: asked.extend({
          rows: z.array(
            z.object({
              month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/u),
              planned_amount: amount,
            })
          ),
        }),
        undo: "İş programı kaydedildi",
        run: ({ contract, rows }) => {
          needOpen(world, contract);
          const twice = doubled(rows.map(({ month }) => month));
          if (twice.length > 0)
            throw fieldErrors(
              twice.map((index) => ({
                field: `rows.${String(index)}.month`,
                message: "Bu ay iki kez yazılmış.",
              }))
            );
          replaceChildren(
            data,
            CONSTRUCTION_TABLE.schedule,
            { contract_id: contract },
            ["month"],
            rows
          );
          return {};
        },
      }),
      "contract.opening": operation({
        input: asked,
        run: ({ contract }) =>
          readOpening(world, needContract(world, contract).id),
      }),
      "contract.importPriorCumulatives": operation({
        input: asked.extend({
          no: z.number().int().min(1).max(9999),
          periodEnd: z.iso.date(),
          a: amount,
          b: z.number().int(),
          advance: amount,
          lines: z.array(z.object({ line: z.string(), done: amount })),
        }),
        undo: "Önceki hakedişler girildi",
        run: (input) => writeOpening(world, input),
      }),
      "contract.removeOpening": operation({
        input: asked,
        undo: "Önceki hakedişler silindi",
        run: ({ contract }) => {
          removeOpening(world, contract);
          return {};
        },
      }),
    }),
  };
};

export { contractModule };
