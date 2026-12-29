import { createSequences, createStore } from "@handijitcom/data/sqlite";
import { uniqueKey } from "@handijitcom/data";
import { asPrice4, asQty4, lineAmount } from "@handijitcom/decimal";
import type { RecordService, RecordServiceRow } from "@handijitcom/engine-kit";
import {
  hasWord,
  operation,
  operationTable,
  searchOver,
  tableRecord,
} from "@handijitcom/engine-kit/sqlite";
import type { OperationTable } from "@handijitcom/engine-kit/sqlite";
import {
  constructionError,
  CONTRACT_LINE,
  isShared,
  MEASUREMENT,
  MEASUREMENT_TARGET,
} from "@handijitcom/engine-project-and-records";
import type {
  ContractLine,
  LedgerLine,
  MeasurementState,
} from "@handijitcom/engine-project-and-records";
import { z } from "zod";

import { needContract, needOpen } from "../contract";
import type { Contract } from "../contract";
import { EVER, ledgerOf } from "../ledger";
import { doerSql, searchSql, titleSql } from "../firm";
import { registerMeasurementOutput } from "../outputs/measurement";
import { CONSTRUCTION_TABLE } from "../schema";
import type { ConstructionWorld } from "../world";
import { takeOffLines } from "./quantity";

/** The whole of a lump sum's line, in percent. */
const ALL = 1_000_000;

type Measurement = RecordServiceRow & {
  readonly code: string;
  readonly contract: string;
  readonly line: string;
  readonly line_code: string;
  readonly measured_on: string;
  readonly qty: number;
  readonly subcontract: string | null;
  readonly status: MeasurementState;
  readonly is_shared: boolean;
  readonly measure_count: number;
  readonly is_in_payment: boolean;
};

const needMeasurement = (
  { record }: ConstructionWorld,
  id: string
): Measurement => {
  const row = record(MEASUREMENT.id).get(id);
  if (row === null) throw constructionError("NOT_FOUND", "Ataşman bulunamadı.");
  return row as Measurement;
};

/** Refuses an approved measurement: the ledger already counts it. */
const needUnapproved = ({ status }: Pick<Measurement, "status">): void => {
  if (status === "approved")
    throw constructionError(
      "WRONG_STATUS",
      "Onaylı ataşman değiştirilemez; önce iade edin."
    );
};

/** The contract's line, when it is the contract's. */
const needLine = (
  { record }: ConstructionWorld,
  contract: string,
  id: string
): RecordServiceRow & Pick<ContractLine, "is_addition"> => {
  const line = record(CONTRACT_LINE.id).get(id);
  if (line === null || line["contract"] !== contract)
    throw constructionError(
      "INVALID",
      "Bu sözleşmenin bir kalemini seçin.",
      "line"
    );
  return line as RecordServiceRow & Pick<ContractLine, "is_addition">;
};

/** A subcontract, by its firm and its work, with the lines of the main contract it does. */
type Taker = {
  readonly id: string;
  readonly name: string;
  readonly lines: readonly string[];
};
/** The subcontracts that do a line by its quantity, each with the lines it does. */
const takersOf = (
  { data: { db } }: ConstructionWorld,
  contract: string
): readonly Taker[] => {
  const rows = db
    .prepare(
      `SELECT k.id AS id, ${titleSql("k")} AS name, l.parent_line_id AS line
        FROM construction_contract k
        JOIN construction_contract_line l ON l.contract_id = k.id AND l.deleted_at IS NULL
        WHERE k.parent_contract_id = ? AND k.deleted_at IS NULL
          AND k.status IN ('active', 'provisional_accepted')
          AND l.parent_line_id IS NOT NULL
          AND (k.kind = 'unit_price' OR l.is_addition = 1)
        ORDER BY k.code_key, l.sort_order`
    )
    .all(contract) as { id: string; name: string; line: string }[];
  const takers = new Map<string, Taker>();
  for (const { id, line, name } of rows)
    takers.set(id, {
      id,
      name,
      lines: [...(takers.get(id)?.lines ?? []), line],
    });
  return [...takers.values()];
};

/**
 * Where a searched word of a measurement may stand: its own row, its line, its two contracts. The
 * lines and contracts are looked through once each, not again for each of their measurements.
 */
const WORDS_IN: readonly string[] = [
  hasWord("t.search"),
  `t.contract_line_id IN (SELECT w.id FROM construction_contract_line w WHERE ${hasWord("w.search")})`,
  ...["contract_id", "subcontract_id"].map(
    (column) =>
      `t.${column} IN (SELECT w.id FROM construction_contract w WHERE ${hasWord(searchSql("w"))})`
  ),
];

const measurementRecord = (world: ConstructionWorld): RecordService => {
  const { clock, data } = world;
  const sequences = createSequences(data);
  const service = tableRecord(data, {
    table: CONSTRUCTION_TABLE.measurement,
    select: `t.code AS code, t.contract_id AS contract, t.contract_line_id AS line,
      t.measured_on AS measured_on, t.qty AS qty, t.subcontract_id AS subcontract,
      t.status AS status, NULLIF(t.return_note, '') AS return_note, t.reviewed_at AS reviewed_at,
      ${titleSql("k")} AS contract_name, k.code AS contract_code, l.code AS line_code,
      l.description AS line_description, l.unit AS unit, l.group_name AS group_name,
      CASE WHEN s.id IS NOT NULL THEN ${doerSql("s")} END AS subcontract_name,
      s.name AS subcontract_work, l.unit_price AS unit_price, p.no AS payment_no,
      k.kind = 'lump_sum' AND l.is_addition = 0 AS is_shared,
      t.payment_id IS NOT NULL OR t.sub_payment_id IS NOT NULL AS is_in_payment,
      (SELECT COUNT(*) FROM construction_quantity_line q WHERE q.owner_id = t.id
        AND q.owner_type = '${MEASUREMENT_TARGET}' AND q.deleted_at IS NULL) AS measure_count`,
    joins: `JOIN construction_contract k ON k.id = t.contract_id AND k.deleted_at IS NULL
      JOIN construction_contract_line l ON l.id = t.contract_line_id
      LEFT JOIN construction_contract s ON s.id = t.subcontract_id
      LEFT JOIN construction_payment p ON p.id = t.payment_id`,
    booleans: ["is_shared", "is_in_payment"],
    read: ({ is_shared, qty, unit_price }) => ({
      // A lump sum's measurement says all that is made until its day: it has no amount of its own.
      amount:
        is_shared === true
          ? null
          : lineAmount(asQty4(qty as number), asPrice4(unit_price as number)),
    }),
    sorts: { code: "t.code_key", measured_on: "t.measured_on" },
    name: "t.code_key DESC",
    keys: { code: "code_key" },
    filters: {
      status: "t.status",
      contract: "t.contract_id",
      line: "t.contract_line_id",
      words: (text) =>
        searchOver(WORDS_IN, (text as readonly string[]).join(" ")),
    },
    write: ({ value, previous }) => {
      const contract = needOpen(world, value("contract") as string);
      if (previous !== null) {
        needUnapproved(previous as Measurement);
        if (previous["contract"] !== contract.id)
          throw constructionError(
            "INVALID",
            "Ataşman başka bir sözleşmeye taşınamaz.",
            "contract"
          );
      }
      const line = needLine(world, contract.id, value("line") as string);
      const shared = isShared(contract, line);
      const measured_on = value("measured_on") as string;
      if (measured_on < contract.signed_on || measured_on > clock.today())
        throw constructionError(
          "INVALID",
          "Ölçü tarihi, sözleşmenin imzasıyla bugün arasında olmalı.",
          "measured_on"
        );
      const qty = (value("qty") as number | null) ?? 0;
      if (previous !== null && previous["measure_count"] !== 0) {
        if (shared)
          throw constructionError(
            "CONFLICT",
            "Ölçü yazılmış ataşman yüzdeyle ödenen bir kaleme geçemez.",
            "line"
          );
        if (previous["qty"] !== qty)
          throw constructionError(
            "INVALID",
            "Bu miktar ölçülerden geliyor; ölçüleri değiştirin.",
            "qty"
          );
      }
      if (shared && (qty < 0 || qty > ALL))
        throw constructionError(
          "INVALID",
          "Gerçekleşme %0 ile %100 arasında olmalı.",
          "qty"
        );
      const subcontract = value("subcontract") as string | null;
      if (
        subcontract !== null &&
        (shared ||
          !takersOf(world, contract.id).some(
            ({ id, lines }) => id === subcontract && lines.includes(line.id)
          ))
      )
        throw constructionError(
          "INVALID",
          "Bu kalem, seçtiğiniz taşeronun sözleşmesinde miktarla ödenen bir kalem değil.",
          "subcontract"
        );
      const code =
        (previous?.["code"] as string | undefined) ??
        sequences.next("construction.measurement", { prefix: "ATŞ-", width: 6 })
          .text;
      return {
        code,
        code_key: uniqueKey(code),
        contract_id: contract.id,
        contract_line_id: line.id,
        measured_on,
        qty,
        subcontract_id: subcontract,
        status: previous?.["status"] ?? "entered",
      };
    },
    canRemove: (row) => {
      needOpen(world, row["contract"] as string);
      if (row["status"] === "approved")
        throw constructionError(
          "WRONG_STATUS",
          "Onaylı ataşman silinemez; önce iade edin."
        );
    },
  });
  return {
    ...service,
    list: ({ search, filters, ...query }) =>
      service.list({
        ...query,
        search: "",
        filters: search === "" ? filters : { ...filters, words: [search] },
      }),
    restore: (item) => {
      const { contract, line, sub } = data.db
        .prepare(
          `SELECT m.contract_id AS contract, l.deleted_at IS NULL AS line,
            s.id IS NULL OR s.deleted_at IS NULL AS sub
            FROM construction_measurement m
            JOIN construction_contract_line l ON l.id = m.contract_line_id
            LEFT JOIN construction_contract s ON s.id = m.subcontract_id WHERE m.id = ?`
        )
        .get(item.id) as { contract: string; line: number; sub: number };
      needOpen(world, contract);
      if (line === 0 || sub === 0)
        throw constructionError(
          "CONFLICT",
          "Bu ataşmanın kalemi ya da taşeronu silindi; önce onu geri alın."
        );
      return service.restore(item);
    },
  };
};

/** What the ledger has of a line now. */
const lineInLedger = (
  world: ConstructionWorld,
  contract: string,
  line: string
): LedgerLine => ledgerOf(world, contract, EVER, line)[0] as LedgerLine;

/** Refuses a measurement that says nothing, or takes a line under what is already made of it. */
const checkQty = (
  world: ConstructionWorld,
  { code, contract, is_shared, line, line_code, qty }: Measurement
): void => {
  if (qty === 0)
    throw constructionError(
      "INVALID",
      is_shared
        ? `${code}: gerçekleşme yüzdesini yazın.`
        : `${code}: ölçüleri ya da miktarı yazın.`,
      "qty"
    );
  const { cum } = lineInLedger(world, contract, line);
  if (is_shared ? qty < cum : cum + qty < 0)
    throw constructionError(
      "INVALID",
      is_shared
        ? `${code}: ${line_code} için %${String(cum / 10_000).replace(".", ",")} gerçekleşme onaylı; daha azı yazılamaz.`
        : `${code}: ${line_code} için bugüne kadar yapılandan fazlası düşülüyor.`,
      "qty"
    );
};

/** The measures as they stand on the page: written with the step they are typed for. */
const typed = takeOffLines.optional();

/** `measurement`: what is measured on the site, checked, and approved for the ledger. */
const measurementModule = (world: ConstructionWorld): OperationTable => {
  const { bridge, clock, data, operations, quantities } = world;
  const store = createStore(data, CONSTRUCTION_TABLE.measurement);
  quantities.own(MEASUREMENT_TARGET, {
    canBeLess: true,
    open: (id) => {
      const row = needMeasurement(world, id);
      needOpen(world, row.contract);
      needUnapproved(row);
      if (row.is_shared)
        throw constructionError(
          "INVALID",
          "Bu kalem yüzdeyle ödenir; ölçü değil gerçekleşme yüzdesi yazılır."
        );
    },
    written: (id, qty) => {
      store.update(id, needMeasurement(world, id).version, { qty });
    },
  });
  registerMeasurementOutput(world, (id) => needMeasurement(world, id));
  /** A measurement with the measures typed on its page written first, when there are any. */
  const measured = (id: string, lines: z.infer<typeof typed>): Measurement => {
    if (lines !== undefined) quantities.save(MEASUREMENT_TARGET, id, lines);
    return needMeasurement(world, id);
  };
  return {
    ...bridge(MEASUREMENT, measurementRecord(world)),
    ...operationTable(operations, "measurement", {
      /** What a measurement of a contract is chosen from: its lines and who does them. */
      "measurement.context": operation({
        input: z.object({ contract: z.string() }),
        run: ({ contract }) => {
          const { kind } = needContract(world, contract);
          return {
            lines: ledgerOf(world, contract, EVER).map(
              ({ code, contract_qty, cum, description, id, ...line }) => ({
                id,
                code,
                description,
                contract_qty,
                cum,
                group_name: line.group_name,
                unit: line.unit,
                is_shared: isShared({ kind } as Contract, line),
              })
            ),
            subcontracts: takersOf(world, contract),
          };
        },
      }),
      "measurement.submit": operation({
        input: z.object({ id: z.string(), lines: typed }),
        undo: "Ataşman kontrole gönderildi",
        run: ({ id, lines }) => {
          const row = measured(id, lines);
          needOpen(world, row.contract);
          if (row.status !== "entered" && row.status !== "returned")
            throw constructionError(
              "WRONG_STATUS",
              "Bu ataşman zaten kontrole gönderildi."
            );
          checkQty(world, row);
          store.update(id, row.version, {
            status: "in_review",
            return_note: "",
          });
          return {};
        },
      }),
      /** The check's answer: approved for the ledger, or given back with why. */
      "measurement.review": operation({
        input: z.discriminatedUnion("isApproved", [
          z.object({
            isApproved: z.literal(true),
            ids: z.array(z.string()).min(1).max(10_000),
            /** Of the one measurement approved on its own page. */
            lines: typed,
          }),
          z.object({
            isApproved: z.literal(false),
            ids: z.array(z.string()).length(1),
            note: z.string().trim().min(1, "İade nedenini yazın.").max(500),
          }),
        ]),
        undo: "Ataşmanın kontrolü yapıldı",
        run: (input) => {
          const lines = input.isApproved ? input.lines : undefined;
          if (lines !== undefined && input.ids.length > 1)
            throw constructionError(
              "INVALID",
              "Ölçüler tek ataşmanla birlikte yazılır."
            );
          const rows = input.ids.map((id) => measured(id, lines));
          for (const { contract } of rows) needOpen(world, contract);
          if (input.isApproved) {
            // The earliest first: a lump sum's percents only go up.
            const byDay = rows.toSorted(
              (a, b) =>
                a.measured_on.localeCompare(b.measured_on) ||
                a.code.localeCompare(b.code)
            );
            for (const row of byDay) {
              if (row.status === "approved")
                throw constructionError(
                  "WRONG_STATUS",
                  `${row.code} zaten onaylı.`
                );
              checkQty(world, row);
              store.update(row.id, row.version, {
                status: "approved",
                return_note: "",
                reviewed_at: clock.now(),
              });
            }
          } else
            for (const row of rows) {
              if (row.is_in_payment)
                throw constructionError(
                  "WRONG_STATUS",
                  "Bu ataşman bir hakedişte; iade edilemez. Farkı yeni bir ataşmanla düzeltin."
                );
              if (row.status !== "in_review" && row.status !== "approved")
                throw constructionError(
                  "WRONG_STATUS",
                  "Yalnız kontrolde olan ya da onaylı ataşman iade edilir."
                );
              store.update(row.id, row.version, {
                status: "returned",
                return_note: input.note,
                reviewed_at: clock.now(),
              });
              if (
                row.status === "approved" &&
                lineInLedger(world, row.contract, row.line).cum < 0
              )
                throw constructionError(
                  "CONFLICT",
                  "Bu ataşman iade edilirse kalemin toplamı eksiye düşer; önce düzeltme ataşmanını iade edin."
                );
            }
          return {};
        },
      }),
    }),
  };
};

export { measurementModule };
