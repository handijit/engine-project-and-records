import type { Row } from "@handijitcom/data";
import { DataError } from "@handijitcom/data";
import type { WriteEvent } from "@handijitcom/data/sqlite";
import type { Database } from "@handijitcom/data/node";
import { EngineError } from "@handijitcom/engine-kit";

/**
 * Why a stored row may not change any more (a closed cash day, an approved period), or null: by
 * its table's name.
 */
type RowLocks = Readonly<Record<string, (row: Row) => string | null>>;

const FINAL = "Onaylı hakediş değiştirilemez, onayı geri alınamaz.";
/** An approved payment's refusal, as the store gives it for a final document. */
const paymentFinal = (): DataError => new DataError(FINAL, "DOCUMENT_FINAL");

/** What an objection's petition says; the rest of its row is how it ended. */
const PETITION = [
  "petition_on",
  "subject",
  "claimed_amount",
  "reason",
  "deleted_at",
] as const;

/** Whether a write touches a petition the approved report speaks of. */
const isPetitionKept = (previous: Row, row: Row): boolean =>
  previous["is_in_report"] === 1 &&
  PETITION.some((field) => previous[field] !== row[field]);

/** The tables whose rows stand under a payment. */
const PARTS: ReadonlySet<string> = new Set([
  "construction_payment_line",
  "construction_payment_deduction",
  "construction_payment_escalation",
]);

/**
 * Runs before every write of the open file, the undo's and the import's among them: a locked row
 * is not changed, removed or brought back, whoever writes. The engine's own are an approved
 * payment with all under it and the petition its report speaks of; what was paid before the program is one too once a payment follows.
 */
const createWriteLock = (
  db: Pick<Database, "prepare">,
  locks: RowLocks
): ((event: WriteEvent) => void) => {
  const isFinal = db.prepare(
    `SELECT 1 FROM construction_payment p WHERE p.id = ? AND p.status = 'approved'
      AND (p.is_opening = 0 OR EXISTS (SELECT 1 FROM construction_payment q
        WHERE q.contract_id = p.contract_id AND q.id <> p.id AND q.deleted_at IS NULL))`
  );
  return ({ previous, row, table }) => {
    if (previous === null) return;
    if (
      table.name === "construction_objection" &&
      isPetitionKept(previous, row)
    )
      throw new DataError(
        "Hakediş raporu bu dilekçeyle onaylandı; dilekçe değiştirilemez ve silinemez. Yalnız sonucunu yazın.",
        "DOCUMENT_FINAL"
      );
    const payment =
      table.name === "construction_payment"
        ? previous["id"]
        : PARTS.has(table.name)
          ? previous["payment_id"]
          : null;
    if (payment !== null && isFinal.get(payment as string) !== undefined)
      throw paymentFinal();
    const why = locks[table.name]?.(previous) ?? null;
    if (why !== null) throw new EngineError(why, "PERIOD_LOCKED");
  };
};

export type { RowLocks };
export { createWriteLock, paymentFinal };
