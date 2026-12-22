import type { RecordServiceRow } from "@handijitcom/engine-kit";
import {
  CONTRACT_LINE,
  doneAmount,
  isShared,
} from "@handijitcom/engine-project-and-records";
import type {
  ContractLine,
  PaymentSheet,
} from "@handijitcom/engine-project-and-records";

import { needContract } from "./contract";
import {
  givenOf,
  isCurrent,
  keptOf,
  needPayment,
  totalsIn,
  withheldOf,
  workPayment,
} from "./payment";
import type { Given } from "./payment";
import type { ConstructionWorld } from "./world";

/**
 * A payment as its page and its papers read it: an approved one as it was kept, another as it was
 * worked out last with what stands in its way now, a draft as it would come out.
 */
const sheetOf = (
  world: Pick<ConstructionWorld, "data" | "record">,
  id: string,
  /** What the user is writing now, not kept yet: the payment as it would come out with it. */
  typed?: Given
): PaymentSheet => {
  const payment = needPayment(world, id);
  const contract = needContract(world, payment.contract);
  const kept = keptOf(world, id);
  const isFinal = payment.status === "approved";
  const worked = isFinal
    ? null
    : workPayment(world, payment, typed ?? givenOf(kept));
  const isStale =
    worked !== null &&
    typed === undefined &&
    payment.status === "calculated" &&
    !isCurrent(world, payment, worked);
  const shown =
    worked !== null && (payment.status === "draft" || typed !== undefined)
      ? worked
      : { ...kept, totals: totalsIn(payment) };
  const line = world.record(CONTRACT_LINE.id);
  return {
    payment,
    totals: shown.totals,
    lines: shown.lines.map((row) => {
      const of = line.get(row.contract_line_id) as RecordServiceRow &
        ContractLine;
      return {
        id: of.id,
        group_name: of.group_name,
        code: of.code,
        description: of.description,
        unit: of.unit,
        contract_qty: of.contract_qty,
        contract_amount: of.amount,
        is_addition: of.is_addition,
        is_shared: isShared(contract, of),
        prev: row.prev_qty,
        period: row.period_qty,
        cum: row.cum_qty,
        unit_price: row.unit_price,
        prev_amount: doneAmount(
          contract,
          { ...of, unit_price: row.unit_price },
          row.prev_qty
        ),
        cum_amount: row.cum_amount,
      };
    }),
    escalation: shown.escalation,
    deductions: shown.deductions,
    checks: [
      ...(isStale
        ? [
            {
              level: "error" as const,
              code: "stale",
              text: "Hesaptan sonra ataşman, sözleşme ya da endeks değişti; yeniden hesaplayın.",
            },
          ]
        : []),
      ...(worked?.checks ?? []),
    ],
    missing: worked?.missing ?? [],
    withheld: isFinal ? [] : withheldOf(world, contract.id),
  };
};

export { sheetOf };
