import { mulDiv, sum } from "@handijitcom/decimal";
import type { SampleScript } from "@handijitcom/engine-kit/sqlite";
import {
  dayAfter,
  lineTotal,
  monthsBetween,
} from "@handijitcom/engine-project-and-records";
import type { ContractLine } from "@handijitcom/engine-project-and-records";

import { sampleMeasurements } from "./sample-measurement";

const WHOLE = 1_000_000;

/** The works the walls' subcontractor does, each with its price under the contract's (Ratio6). */
const WALL_WORKS = [
  ["ÖR.03.002", 780_000],
  ["ÖR.03.001", 780_000],
  ["ÖR.05.001", 810_000],
] as const;
/** The electric works by their stages: a lump sum paid by shares. */
const ELECTRIC_STAGES = [
  ["Boru ve buat döşenmesi", 300_000],
  ["Kablo çekilmesi", 400_000],
  ["Armatür, priz ve anahtar takılması", 250_000],
  ["Topraklama ve ölçümler", 50_000],
] as const;

/** The day `months` after the first of a day's month (before it, when negative). */
const monthStart = (day: string, months: number): string => {
  const count =
    Number(day.slice(0, 4)) * 12 + Number(day.slice(5, 7)) - 1 + months;
  return `${String(Math.floor(count / 12))}-${String((count % 12) + 1).padStart(2, "0")}-01`;
};

/** A contract amount over its months: little at both ends, most in the middle. */
const spread = (
  amount: number,
  months: readonly string[]
): readonly { month: string; planned_amount: number }[] => {
  const weights = months.map((_, index) =>
    Math.min(index + 1, months.length - index)
  );
  const total = sum(weights);
  const planned = weights.map((weight) => mulDiv(amount, weight, total));
  // What rounding leaves is the last month's.
  planned[planned.length - 1] = amount - sum(planned.slice(0, -1));
  return months.map((month, index) => ({
    month,
    planned_amount: planned[index] as number,
  }));
};

/** The school's contract with its administration, out of its estimate, and its two subcontracts. */
const sampleContracts: (
  call: Parameters<SampleScript>[0],
  context: {
    readonly today: string;
    readonly estimate: string;
    readonly indices: readonly string[];
  }
) => void = (call, { estimate, indices, today }) => {
  const saved = (channel: string, values: object): string =>
    (call(`${channel}:save`, values) as { row: { id: string } }).row.id;
  const firm = (name: string, kind: string, notes: string): string =>
    saved("party.account", { name, kind, notes });
  const signed_on = monthStart(today, -7);
  const site_handover_on = dayAfter(signed_on, 9);
  const end_on = dayAfter(monthStart(today, 11), -1);
  const { total: amount } = call("estimate.sheet", { estimate }) as {
    total: number;
  };
  const school = {
    name: "24 derslikli okul binası yapım işi",
    employer: firm(
      "Örnek İl Özel İdaresi Yapı Kontrol Müdürlüğü",
      "administration",
      "Kontrol teşkilatı: Selin Aydın"
    ),
    is_public: true,
    contract_no: "2026/118",
    tender_no: "2026/000118",
    announced_on: monthStart(today, -10),
    tender_date: monthStart(today, -9),
    signed_on,
    site_handover_on,
    end_on,
    amount,
    advance_amount: mulDiv(amount, 100_000, WHOLE),
    advance_recovery_rate: 1_500,
    performance_bond_amount: mulDiv(amount, 60_000, WHOLE),
    price_escalation: true,
    base_index_month: monthStart(today, -9).slice(0, 7),
    prepared_by: "Emre Şahin, şantiye şefi",
    checked_by: "Selin Aydın, kontrol mühendisi",
    approved_by: "Okan Tuna, müdür",
  };
  const { id: main } = call("contract.open", {
    contract: school,
    estimate,
    template: "public_2025",
  }) as { id: string };
  call("contract.saveCoefficients", {
    contract: main,
    rows: [
      ["a", 280_000],
      ["b1", 250_000],
      ["b2", 320_000],
      ["c", 150_000],
    ].map(([symbol, coef], index) => ({
      symbol,
      coef,
      index_name: indices[index],
    })),
  });
  call("contract.saveSchedule", {
    contract: main,
    rows: spread(amount, monthsBetween(site_handover_on, end_on)),
  });

  const lines = call("contract.sheet", {
    contract: main,
  }) as readonly ContractLine[];
  const sub = (values: object): string =>
    saved("contract.contract", {
      role: "subcontract",
      parent: main,
      signed_on: monthStart(today, -5),
      end_on: monthStart(today, 6),
      prepared_by: "Emre Şahin, şantiye şefi",
      ...values,
    });
  const own = WALL_WORKS.map(([code, share]) => {
    const line = lines.find((row) => row.code === code) as ContractLine;
    return { ...line, unit_price: mulDiv(line.unit_price, share, WHOLE) };
  });
  const walls = sub({
    name: "Duvar ve sıva işleri",
    contractor: firm(
      "Usta Duvar ve Sıva",
      "subcontractor",
      "Yetkili: Halil Usta"
    ),
    amount: sum(
      own.map((line) =>
        lineTotal(
          { kind: "unit_price", amount: 0 },
          { ...line, is_addition: false }
        )
      )
    ),
  });
  for (const { code, contract_qty, group_name, unit_price } of own)
    saved("contract.line", {
      contract: walls,
      group_name,
      code,
      contract_qty,
      unit_price,
    });
  const electric = sub({
    name: "Elektrik tesisatı işleri",
    contractor: firm(
      "Işık Elektrik Taahhüt",
      "subcontractor",
      "Yetkili: Nur Işık"
    ),
    kind: "lump_sum",
    amount: 185_000_000,
  });
  ELECTRIC_STAGES.forEach(([description, weight], index) => {
    saved("contract.line", {
      contract: electric,
      group_name: "Elektrik işleri",
      code: String(index + 1),
      description,
      weight,
    });
  });
  for (const contract of [walls, electric])
    call("contract.applyDeductionTemplate", { contract, template: "private" });
  sampleMeasurements(call, {
    today,
    dayOf: (ago, day) => dayAfter(monthStart(today, -ago), day - 1),
    main,
    walls: { id: walls, codes: WALL_WORKS.map(([code]) => code) },
    electric,
  });
  // The electric works have none yet: their first payment is the user's to make.
  const endOf = (ago: number): string =>
    dayAfter(monthStart(today, 1 - ago), -1);
  for (const [contract, ends] of [
    [main, [5, 3, 2]],
    [walls, [2]],
  ] as const)
    for (const ago of ends) {
      const id = saved("payment.payment", { contract, period_end: endOf(ago) });
      call("payment.approve", { id, isDeductionsConfirmed: true });
      // All of the older payments' money came; half of the last one's is waited for.
      const {
        totals: { payable },
      } = call("payment.sheet", { id }) as { totals: { payable: number } };
      saved("payment.receipt", {
        payment: id,
        amount: ago === 2 ? Math.round(payable / 2) : payable,
        received_on: dayAfter(endOf(ago), 20),
      });
    }
  // The last month's waits for the user's look.
  saved("payment.payment", { contract: main, period_end: endOf(1) });
};

export { sampleContracts };
