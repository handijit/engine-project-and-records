import type {
  LedgerEntry,
  LedgerLine,
} from "@handijitcom/engine-project-and-records";
import { partsOf, progressOf } from "@handijitcom/engine-project-and-records";

import { needContract } from "./contract";
import { contractLines } from "./contract-lines";
import { doerSql } from "./firm";
import type { ConstructionWorld } from "./world";

type World = Pick<ConstructionWorld, "data" | "record">;

/**
 * The last approved payment a day stands on: one whose period was over by then, or that was already
 * approved that day (a payment may be made before its period is over).
 */
const BASE = `SELECT p.id AS id, p.no AS no FROM construction_payment p
  WHERE p.contract_id = ?1 AND p.status = 'approved' AND p.deleted_at IS NULL
    AND (p.period_end <= ?2 OR report_day(p.approved_at) <= ?2)
  ORDER BY p.no DESC LIMIT 1`;

/**
 * The approved measurements a contract's payments go by until a day: its own, and those of its main
 * contract given to it. The subcontractor's name stands on the main contract's own. Paid are those
 * of the payments up to the one the day stands on.
 */
const ENTRIES = `SELECT m.id AS id, m.code AS code, m.measured_on AS measured_on, m.qty AS qty,
    m.contract_line_id AS line, m.contract_id = ?1 AS is_own,
    CASE WHEN m.contract_id = ?1 THEN ${doerSql("s")} END AS subcontract,
    p.id IS NOT NULL AS is_paid
  FROM construction_measurement m
  LEFT JOIN construction_contract s ON s.id = m.subcontract_id
  LEFT JOIN construction_payment p ON p.status = 'approved' AND p.deleted_at IS NULL
    AND p.no <= ?4 AND p.id = CASE WHEN m.contract_id = ?1 THEN m.payment_id ELSE m.sub_payment_id END
  WHERE ?1 IN (m.contract_id, m.subcontract_id) AND m.status = 'approved'
    AND m.measured_on <= ?2 AND m.deleted_at IS NULL
    AND (?3 IS NULL OR m.contract_line_id IN (?3,
      (SELECT o.parent_line_id FROM construction_contract_line o WHERE o.id = ?3)))
  ORDER BY m.measured_on, m.code_key`;

/** What every line had come to in a payment. */
const PAID = `SELECT contract_line_id AS line, cum_qty AS qty
  FROM construction_payment_line WHERE deleted_at IS NULL AND payment_id = ?`;

/** A subcontract's lines by the main contract's line each is a part of; of two, the first. */
const OWN_LINES = `SELECT l.parent_line_id AS main, l.id AS id
  FROM construction_contract_line l JOIN construction_contract k ON k.id = l.contract_id
  WHERE k.id = ? AND l.parent_line_id IS NOT NULL AND l.deleted_at IS NULL
    AND (k.kind = 'unit_price' OR l.is_addition = 1)
  ORDER BY l.is_addition DESC, l.sort_order DESC, l.id DESC`;

type Entry = Omit<LedgerEntry, "part">;
type EntryRow = Omit<Entry, "is_paid"> & {
  readonly line: string;
  readonly is_own: number;
  readonly is_paid: number;
};

/**
 * The green ledger: every line of a contract with what was made of it until a day. `only` asks one
 * line of it, as each of a thousand approvals does.
 */
const ledgerOf = (
  world: World,
  id: string,
  until: string,
  only: string | null = null
): readonly LedgerLine[] => {
  const { db } = world.data;
  const contract = needContract(world, id);
  const base = (db.prepare(BASE).get(id, until) as
    { id: string; no: number } | undefined) ?? { id: null, no: 0 };
  const before = new Map(
    (db.prepare(PAID).all(base.id) as { line: string; qty: number }[]).map(
      ({ line, qty }) => [line, qty]
    )
  );
  const own = new Map(
    (db.prepare(OWN_LINES).all(id) as { main: string; id: string }[]).map(
      (row) => [row.main, row.id]
    )
  );
  const entries = new Map<string | undefined, Entry[]>();
  for (const { is_own, is_paid, line, ...entry } of db
    .prepare(ENTRIES)
    .all(id, until, only, base.no) as EntryRow[]) {
    const key = is_own === 1 ? line : own.get(line);
    const known = entries.get(key) ?? [];
    known.push({ ...entry, is_paid: is_paid === 1 });
    entries.set(key, known);
  }
  return contractLines(world, id, only).map((line) => {
    const made = entries.get(line.id) ?? [];
    const prev = before.get(line.id) ?? 0;
    const parts = partsOf(contract, line, prev, made);
    return {
      ...line,
      ...progressOf(contract, line, prev, made),
      measurements: made.map((entry, index) => ({
        ...entry,
        part: parts[index] as number,
      })),
    };
  });
};

/** Every day there is: the ledger as it stands. */
const EVER = "9999-12-31";

export { EVER, ledgerOf };
