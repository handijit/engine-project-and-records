import { sum } from "@handijitcom/decimal";
import {
  constructionError,
  doneAmount,
  isShared,
  scheduleVariance,
  workByMonths,
} from "@handijitcom/engine-project-and-records";
import type {
  OpeningWork,
  ScheduleMonth,
  SubCompareRow,
  VarianceMonth,
} from "@handijitcom/engine-project-and-records";

import { needContract } from "./contract";
import { doerSql } from "./firm";
import { ledgerOf } from "./ledger";
import type { ConstructionWorld } from "./world";

type World = Pick<ConstructionWorld, "data" | "record">;

const openingWork = (
  { data: { db } }: World,
  contract: string
): OpeningWork | null => {
  const opening = db
    .prepare(
      `SELECT id, period_end, a_amount AS amount FROM construction_payment
        WHERE contract_id = ? AND is_opening = 1 AND deleted_at IS NULL`
    )
    .get(contract) as
    { id: string; period_end: string; amount: number } | undefined;
  if (opening === undefined) return null;
  const lines = db
    .prepare(
      `SELECT contract_line_id AS line, cum_qty AS done FROM construction_payment_line
        WHERE payment_id = ? AND deleted_at IS NULL`
    )
    .all(opening.id) as { line: string; done: number }[];
  return {
    period_end: opening.period_end,
    amount: opening.amount,
    done: new Map(lines.map(({ done, line }) => [line, done])),
  };
};

/** A contract's months beside its work schedule, out of the approved measurements. */
const varianceOf = (
  world: World,
  id: string,
  today: string
): readonly VarianceMonth[] =>
  scheduleVariance(
    world.data.db
      .prepare(
        `SELECT month, planned_amount FROM construction_schedule
          WHERE contract_id = ? AND deleted_at IS NULL`
      )
      .all(id) as ScheduleMonth[],
    workByMonths(
      needContract(world, id),
      ledgerOf(world, id, today),
      openingWork(world, id)
    ),
    today.slice(0, 7)
  );

/**
 * The lines of a main contract its subcontracts do, with what each has come to until a day. A line
 * paid by its share of a lump sum has no quantity to set beside another.
 */
const subCompareOf = (
  world: World,
  id: string,
  until: string
): readonly SubCompareRow[] => {
  const main = needContract(world, id);
  if (main.role !== "main")
    throw constructionError(
      "INVALID",
      "Karşılaştırma ana sözleşmede yapılır.",
      "contract"
    );
  const own = world.data.db
    .prepare(
      `SELECT l.id AS line, l.parent_line_id AS main, k.id AS contract, ${doerSql("k")} AS firm
        FROM construction_contract k
        JOIN construction_contract_line l ON l.contract_id = k.id AND l.deleted_at IS NULL
        WHERE k.parent_contract_id = ? AND k.deleted_at IS NULL AND l.parent_line_id IS NOT NULL
        ORDER BY k.code_key`
    )
    .all(id) as {
    line: string;
    main: string;
    contract: string;
    firm: string;
  }[];
  const mainOf = new Map(own.map((row) => [row.line, row.main]));
  const firmOf = new Map(own.map((row) => [row.contract, row.firm]));
  const parts = [...new Set(own.map(({ contract }) => contract))].flatMap(
    (sub) => {
      const contract = needContract(world, sub);
      return ledgerOf(world, sub, until)
        .filter((line) => mainOf.has(line.id) && !isShared(contract, line))
        .map((line) => ({
          line: mainOf.get(line.id),
          contract: sub,
          name: firmOf.get(sub) as string,
          cum: line.cum,
          amount: doneAmount(contract, line, line.cum),
        }));
    }
  );
  return ledgerOf(world, id, until).flatMap((line) => {
    const subs = parts
      .filter((part) => part.line === line.id)
      .map(({ amount, contract, cum, name }) => ({
        contract,
        name,
        cum,
        amount,
      }));
    if (subs.length === 0 || isShared(main, line)) return [];
    const sub_cum = sum(subs.map(({ cum }) => cum));
    return [
      {
        id: line.id,
        group_name: line.group_name,
        code: line.code,
        description: line.description,
        unit: line.unit,
        main_cum: line.cum,
        main_amount: doneAmount(main, line, line.cum),
        subs,
        sub_cum,
        sub_amount: sum(subs.map(({ amount }) => amount)),
        over: Math.max(0, sub_cum - line.cum),
      },
    ];
  });
};

export { subCompareOf, varianceOf };
