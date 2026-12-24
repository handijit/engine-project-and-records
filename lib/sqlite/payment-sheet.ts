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
  some,
  stateOf,
  totalsIn,
  withheldOf,
  workPayment,
} from "./payment";
import { subCompareOf } from "./follow";
import type { ConstructionWorld } from "./world";

/**
 * A payment as its page and its papers read it: an approved one as it was kept, another as it
 * comes out now, with what stands in its way.
 */
const sheetOf = (
  world: Pick<ConstructionWorld, "data" | "record">,
  id: string
): PaymentSheet => {
  const payment = needPayment(world, id);
  const contract = needContract(world, payment.contract);
  const kept = keptOf(world, id);
  const worked =
    payment.status === "approved"
      ? null
      : workPayment(world, payment, givenOf(kept));
  const shown = worked ?? { ...kept, totals: totalsIn(payment) };
  const line = world.record(CONTRACT_LINE.id);
  // The main contract's lines this subcontract and the others are past together.
  const past =
    worked === null || contract.parent === null
      ? []
      : subCompareOf(world, contract.parent, payment.period_end).filter(
          ({ over, subs }) =>
            over > 0 && subs.some((sub) => sub.contract === contract.id)
        );
  return {
    payment:
      worked === null ? payment : { ...payment, status: stateOf(worked) },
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
      ...(worked?.checks ?? []),
      ...(past.length > 0
        ? [
            {
              level: "warning" as const,
              code: "subOver",
              text: `Taşeronlarda yazılan miktar ana sözleşmede yapılanı aşıyor: ${some(past.map(({ code }) => code))}.`,
            },
          ]
        : []),
    ],
    missing: worked?.missing ?? [],
    unconfirmed: (worked?.unconfirmed ?? []).map(({ label, rate }) => ({
      label,
      rate,
    })),
    is_stale: worked !== null && !isCurrent(world, payment, worked),
    withheld: worked === null ? [] : withheldOf(world, contract.id),
  };
};

export { sheetOf };
