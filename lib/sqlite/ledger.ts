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
 * The approved measurements a contract's payments go by until a day: its own, and those of its main
 * contract given to it. The subcontractor's name stands on the main contract's own.
 */
const ENTRIES = `SELECT m.id AS id, m.code AS code, m.measured_on AS measured_on, m.qty AS qty,
    m.contract_line_id AS line, m.contract_id = ?1 AS is_own,
    CASE WHEN m.contract_id = ?1 THEN ${doerSql("s")} END AS subcontract,
    p.id IS NOT NULL AS is_paid
  FROM construction_measurement m
  LEFT JOIN construction_contract s ON s.id = m.subcontract_id
  LEFT JOIN construction_payment p ON p.status = 'approved' AND p.deleted_at IS NULL
    AND p.id = CASE WHEN m.contract_id = ?1 THEN m.payment_id ELSE m.sub_payment_id END
  WHERE ?1 IN (m.contract_id, m.subcontract_id) AND m.status = 'approved'
    AND m.measured_on <= ?2 AND m.deleted_at IS NULL
    AND (?3 IS NULL OR m.contract_line_id IN (?3,
      (SELECT o.parent_line_id FROM construction_contract_line o WHERE o.id = ?3)))
  ORDER BY m.measured_on, m.code_key`;

/** What every line had come to in the last approved payment. */
const PAID = `SELECT l.contract_line_id AS line, l.cum_qty AS qty
  FROM construction_payment_line l
  WHERE l.deleted_at IS NULL AND l.payment_id = (SELECT p.id FROM construction_payment p
    WHERE p.contract_id = ? AND p.status = 'approved' AND p.deleted_at IS NULL
    ORDER BY p.no DESC LIMIT 1)`;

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
  const before = new Map(
    (db.prepare(PAID).all(id) as { line: string; qty: number }[]).map(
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
    .all(id, until, only) as EntryRow[]) {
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

export { ledgerOf };
