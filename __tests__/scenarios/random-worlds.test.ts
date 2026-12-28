// S13: whatever is done in whatever order, the promises of the engine document's section 3.4 hold.
import { checkWorlds, runWorld } from "@handijitcom/engine-kit/testing";
import type { Invariant, WorldStep } from "@handijitcom/engine-kit/testing";
import type { LedgerLine } from "@handijitcom/engine-project-and-records";
import type { ConstructionWorld } from "@handijitcom/engine-project-and-records/sqlite";
import { createTestWorld } from "@handijitcom/engine-project-and-records/testing";
import type { TestWorld } from "@handijitcom/engine-project-and-records/testing";
import { describe, expect, it } from "vitest";

type Row = Readonly<Record<string, unknown>> & {
  readonly id: string;
  readonly version: number;
};
type Job = { readonly id: string; readonly lines: readonly string[] };
type World = {
  readonly host: TestWorld;
  readonly engine: ConstructionWorld;
  readonly clock: { now: number };
  /** A main contract by quantity with escalation and an advance, its subcontract, a lump sum. */
  readonly jobs: readonly [main: Job, sub: Job, whole: Job];
  /** Every approved payment as it was when it was first seen. */
  readonly closed: Map<string, string>;
};

const four = (value: number): number => Math.round(value * 10_000);
const six = (value: number): number => Math.round(value * 1_000_000);
const lira = (value: number): number => Math.round(value * 100);
const ADVANCE = lira(100_000);
const MONTHS = ["04", "05", "06", "07", "08", "09", "10", "11"] as const;
const LAST_DAYS = [30, 31, 30, 31, 31, 30, 31, 30] as const;

const setup = (): World => {
  const clock = { now: Date.parse("2026-12-23T09:00:00Z") };
  let engine: ConstructionWorld | undefined;
  const host = createTestWorld({
    now: () => clock.now++,
    sector: {
      operations: (opened) => {
        engine = opened;
        return {};
      },
    },
  });
  host.call("shell.day.start");
  const save = (channel: string, values: object): string =>
    host.call<Row>(`${channel}:save`, values).id;
  const firm = (name: string): string => save("party.account", { name });
  const job = (values: object, lines: readonly object[]): Job => {
    const id = save("contract.contract", {
      employer: firm(`İdare ${String(clock.now)}`),
      signed_on: "2026-04-01",
      end_on: "2027-03-31",
      amount: lira(1_000_000),
      ...values,
    });
    return {
      id,
      lines: lines.map((line, index) =>
        save("contract.line", {
          contract: id,
          group_name: "Bina",
          code: String(index + 1),
          description: "İş",
          unit: "m³",
          ...line,
        })
      ),
    };
  };
  const priced = [
    { contract_qty: four(1_000), unit_price: four(333.33) },
    { contract_qty: four(700), unit_price: four(951.4286) },
  ];
  const main = job(
    {
      name: "Okul",
      is_public: true,
      announced_on: "2026-01-10",
      advance_amount: ADVANCE,
      advance_recovery_rate: 1_500,
      price_escalation: true,
      base_index_month: "02.2026",
    },
    priced
  );
  const sub = job(
    {
      name: "Duvar",
      role: "subcontract",
      parent: main.id,
      contractor: firm("Taşeron"),
      employer: null,
    },
    [{ contract_qty: four(500), unit_price: four(250.5) }]
  );
  const whole = job({ name: "Tesisat", kind: "lump_sum" }, [
    { weight: six(0.333333) },
    { weight: six(0.666667) },
  ]);
  for (const [{ id: contract }, template] of [
    [main, "public_2025"],
    [sub, "private"],
    [whole, "private"],
  ] as const) {
    host.call("contract.applyDeductionTemplate", { contract, template });
  }
  host.call("contract.saveCoefficients", {
    contract: main.id,
    rows: [
      { symbol: "a", index_name: "İşçilik", coef: six(0.4) },
      { symbol: "b", index_name: "Demir", coef: six(0.6) },
    ],
  });
  for (const [index_name, value] of [
    ["İşçilik", 1_000],
    ["Demir", 777.77],
  ] as const)
    save("pricebook.index-value", {
      index_name,
      month: "02.2026",
      value: six(value),
    });
  return {
    host,
    engine: engine as ConstructionWorld,
    clock,
    jobs: [main, sub, whole],
    closed: new Map(),
  };
};

const all = <R>({ engine }: World, sql: string, ...params: string[]): R[] =>
  engine.data.db.prepare(sql).all(...params) as R[];
/** What is refused is no broken promise: the answer is the refusal's code. */
const ask = ({ host }: World, channel: string, input: object): unknown => {
  const given = host.answer<{ ok?: boolean; code?: string } | null>(
    channel,
    input
  );
  return given?.ok === false ? given.code : "ok";
};
const pick = <T>(items: readonly T[], draw: number): T | undefined =>
  items[Math.floor(draw * items.length)];
const dayIn = (draw: number, day: number): string =>
  `2026-${pick(MONTHS, draw) as string}-${String(1 + Math.floor(day * 28)).padStart(2, "0")}`;
const openOf = (world: World): Row[] =>
  all<Row>(
    world,
    `SELECT * FROM construction_payment WHERE status <> 'approved' AND deleted_at IS NULL
      ORDER BY no, id`
  );

type Step = (world: World, draws: readonly number[]) => unknown;
const at = (draws: readonly number[], index: number): number =>
  draws[index] as number;

const STEPS: Readonly<Record<string, Step>> = {
  measure: (world, draws) => {
    const job = pick(world.jobs, at(draws, 0)) as Job;
    const isWhole = job === world.jobs[2];
    // Now and then a correction.
    const size = at(draws, 2) * 120 - 15;
    const { id } = world.host.call<Row>("measurement.measurement:save", {
      contract: job.id,
      line: pick(job.lines, at(draws, 1)),
      measured_on: dayIn(at(draws, 3), at(draws, 4)),
      qty: isWhole ? four(Math.floor(at(draws, 2) * 101)) : four(size),
    });
    return ask(world, "measurement.review", { isApproved: true, ids: [id] });
  },
  giveBack: (world, draws) => {
    const row = pick(
      all<Row>(
        world,
        `SELECT id, version FROM construction_measurement
          WHERE status = 'approved' AND deleted_at IS NULL ORDER BY code_key`
      ),
      at(draws, 0)
    );
    return row === undefined
      ? "none"
      : ask(world, "measurement.review", {
          isApproved: false,
          ids: [row.id],
          note: "Yanlış",
        });
  },
  give: (world, draws) => {
    // The main contract's own work, given to the subcontract.
    const [main, sub] = world.jobs;
    const { id } = world.host.call<Row>("measurement.measurement:save", {
      contract: main.id,
      line: main.lines[0],
      measured_on: dayIn(at(draws, 0), at(draws, 1)),
      qty: four(at(draws, 2) * 80),
      subcontract: sub.id,
    });
    return ask(world, "measurement.review", { isApproved: true, ids: [id] });
  },
  index: (world, draws) => {
    const month = pick(MONTHS, at(draws, 0)) as string;
    return ask(world, "pricebook.index-value:save", {
      index_name: at(draws, 1) < 0.5 ? "İşçilik" : "Demir",
      month: `${month}.2026`,
      value: six(700 + at(draws, 2) * 500),
    });
  },
  open: (world, draws) => {
    const at0 = Math.floor(at(draws, 1) * MONTHS.length);
    return ask(world, "payment.payment:save", {
      contract: (pick(world.jobs, at(draws, 0)) as Job).id,
      period_end: `2026-${MONTHS[at0] as string}-${String(LAST_DAYS[at0])}`,
      kind: at(draws, 2) < 0.03 ? "final" : "interim",
      is_last_interim: at(draws, 3) < 0.1,
    });
  },
  calculate: (world, draws) => {
    const row = pick(openOf(world), at(draws, 0));
    if (row === undefined) return "none";
    const { escalation, withheld } = world.host.call<{
      escalation: { work_month: string; settles_id: string | null }[];
      withheld: { label: string; amount: number }[];
    }>("payment.sheet", { id: row.id });
    const back = at(draws, 1) < 0.2 ? pick(withheld, at(draws, 2)) : undefined;
    const input = {
      id: row.id,
      months: escalation
        .filter(({ settles_id }) => settles_id === null)
        .map(({ work_month }) => ({
          month: work_month,
          index_month: work_month,
          work: null,
          is_deferred: at(draws, 3) < 0.6,
        })),
      extras:
        back === undefined
          ? []
          : [
              {
                kind: "refund",
                label: "İade",
                // Sometimes more than there is.
                amount: Math.max(
                  1,
                  Math.round(back.amount * at(draws, 4) * 1.2)
                ),
                note: "Eksik giderildi",
                refund_of: back.label,
              },
            ],
    };
    const first = ask(world, "payment.calculate", input);
    const kept = keptOf(world, row.id);
    // The same input comes to the same kuruş (10).
    if (
      first !== ask(world, "payment.calculate", input) ||
      kept !== keptOf(world, row.id)
    )
      throw new Error("a second calculation differs");
    return first;
  },
  approve: (world, draws) => {
    const row = pick(openOf(world), at(draws, 0));
    return row === undefined
      ? "none"
      : ask(world, "payment.approve", {
          id: row.id,
          isDeductionsConfirmed: true,
        });
  },
  // Pressed by mistake: only the last one of a contract comes back.
  unapprove: (world, draws) => {
    const row = pick(
      all<Row>(
        world,
        "SELECT id FROM construction_payment WHERE status = 'approved' AND deleted_at IS NULL"
      ),
      at(draws, 0)
    );
    if (row === undefined || at(draws, 1) < 0.5) return "none";
    const answer = ask(world, "payment.approve.reverse", { id: row.id });
    if (answer === "ok") world.closed.delete(row.id);
    return answer;
  },
  drop: (world, draws) => {
    const row = pick(openOf(world), at(draws, 0));
    return row === undefined || at(draws, 1) < 0.6
      ? "none"
      : ask(world, "payment.payment:remove", {
          id: row.id,
          version: row.version,
        });
  },
  reprice: (world, draws) => {
    // A price that was paid does not change; another may.
    const [main] = world.jobs;
    const line = world.host.call<Row>(
      "contract.line:get",
      pick(main.lines, at(draws, 0))
    );
    return ask(world, "contract.line:save", {
      id: line.id,
      version: line.version,
      unit_price: four(100 + at(draws, 1) * 900),
    });
  },
};

/** A payment with all under it, without what a calculation always stamps anew. */
const keptOf = (world: World, id: string): string =>
  JSON.stringify([
    all(
      world,
      `SELECT no, kind, period_start, period_end, a_amount, b_amount, c_amount, d_amount, e_amount,
          f_amount, g_amount, h_amount, payable_amount, status, approved_at
        FROM construction_payment WHERE id = ? AND deleted_at IS NULL`,
      id
    ),
    all(
      world,
      `SELECT contract_line_id, prev_qty, period_qty, cum_qty, unit_price, cum_amount
        FROM construction_payment_line WHERE payment_id = ? AND deleted_at IS NULL
        ORDER BY contract_line_id`,
      id
    ),
    all(
      world,
      `SELECT kind, label, base_amount, rate, amount, refund_of
        FROM construction_payment_deduction WHERE payment_id = ? AND deleted_at IS NULL
        ORDER BY sort_order`,
      id
    ),
    all(
      world,
      `SELECT work_month, index_month, work_amount, advance_amount, b, pn, amount, status, settles_id
        FROM construction_payment_escalation WHERE payment_id = ? AND deleted_at IS NULL
        ORDER BY work_month, settles_id`,
      id
    ),
  ]);

const APPROVED = "p.status = 'approved' AND p.deleted_at IS NULL";
/** The approved payment before a payment `p`. */
const BEFORE = `LEFT JOIN construction_payment o ON o.contract_id = p.contract_id AND o.no = p.no - 1
  AND o.status = 'approved' AND o.deleted_at IS NULL`;
const none =
  (sql: string) =>
  (world: World): string[] =>
    all<object>(world, sql).map((row) => JSON.stringify(row));

/** Reads the file as it was on a day: what was measured and paid after it is taken out, and put back. */
const fileOf = <T>({ engine }: World, day: string, read: () => T): T => {
  const { db } = engine.data;
  const later = "(SELECT id FROM construction_payment WHERE period_end > ?)";
  db.exec("SAVEPOINT that_day");
  try {
    for (const sql of [
      "DELETE FROM construction_measurement WHERE measured_on > ?",
      `UPDATE construction_measurement SET payment_id = NULL WHERE payment_id IN ${later}`,
      `UPDATE construction_measurement SET sub_payment_id = NULL WHERE sub_payment_id IN ${later}`,
      "UPDATE construction_payment SET deleted_at = 'x' WHERE period_end > ?",
    ])
      db.prepare(sql).run(day);
    return read();
  } finally {
    db.exec("ROLLBACK TO that_day");
    db.exec("RELEASE that_day");
  }
};

const INVARIANTS: readonly Invariant<World>[] = [
  {
    name: "1: a line goes on from the approved payment before",
    check: none(
      `SELECT p.no, l.prev_qty, l.period_qty, l.cum_qty, IFNULL(x.cum_qty, 0) AS before
        FROM construction_payment p
        JOIN construction_payment_line l ON l.payment_id = p.id AND l.deleted_at IS NULL ${BEFORE}
        LEFT JOIN construction_payment_line x ON x.payment_id = o.id AND x.deleted_at IS NULL
          AND x.contract_line_id = l.contract_line_id
        WHERE p.deleted_at IS NULL AND (l.cum_qty <> l.prev_qty + l.period_qty
          OR l.prev_qty <> IFNULL(x.cum_qty, 0) OR l.cum_qty < 0)`
    ),
  },
  {
    name: "2: only approved work is paid, once",
    check: none(
      `SELECT m.code, m.status FROM construction_measurement m
        LEFT JOIN construction_payment p ON p.id = m.payment_id
        LEFT JOIN construction_payment s ON s.id = m.sub_payment_id
        WHERE (m.payment_id IS NOT NULL OR m.sub_payment_id IS NOT NULL)
          AND (m.status <> 'approved' OR m.deleted_at IS NOT NULL
            OR IFNULL(p.status, 'approved') <> 'approved'
            OR IFNULL(s.status, 'approved') <> 'approved')`
    ),
  },
  {
    name: "2: a line paid by quantity is the sum of its measurements",
    check: none(
      `SELECT p.no, l.cum_qty, (SELECT IFNULL(SUM(m.qty), 0) FROM construction_measurement m
            JOIN construction_payment q ON q.id IN (m.payment_id, m.sub_payment_id)
            WHERE q.contract_id = p.contract_id AND q.no <= p.no
              AND l.contract_line_id IN (m.contract_line_id, (SELECT c.id
                FROM construction_contract_line c WHERE c.contract_id = p.contract_id
                  AND c.parent_line_id = m.contract_line_id))) AS measured
        FROM construction_payment p
        JOIN construction_contract k ON k.id = p.contract_id AND k.kind = 'unit_price'
        JOIN construction_payment_line l ON l.payment_id = p.id AND l.deleted_at IS NULL
        WHERE ${APPROVED} AND l.cum_qty <> measured`
    ),
  },
  {
    name: "3: an approved payment stays as it was",
    check: (world) =>
      all<{ id: string }>(
        world,
        "SELECT id FROM construction_payment WHERE approved_at IS NOT NULL"
      ).flatMap(({ id }) => {
        const now = keptOf(world, id);
        const then = world.closed.get(id) ?? now;
        world.closed.set(id, then);
        return now === then ? [] : [`${then} became ${now}`];
      }),
  },
  {
    name: "4: no more of the advance is taken back than was given",
    check: none(
      `SELECT k.name, SUM(d.amount) AS taken, k.advance_amount AS given
        FROM construction_payment_deduction d
        JOIN construction_payment p ON p.id = d.payment_id AND ${APPROVED}
        JOIN construction_contract k ON k.id = p.contract_id
        WHERE d.kind = 'advance_offset' AND d.deleted_at IS NULL
        GROUP BY k.id
        HAVING taken > given OR taken < 0
          OR (MAX(p.is_last_interim OR p.kind = 'final') = 1 AND taken <> given)`
    ),
  },
  {
    name: "a payment's rows add up",
    check: none(
      `SELECT p.no, p.status, p.a_amount, p.b_amount, p.c_amount, p.d_amount, p.e_amount
        FROM construction_payment p ${BEFORE}
        WHERE p.deleted_at IS NULL AND p.status <> 'draft' AND (
          p.c_amount <> p.a_amount + p.b_amount OR p.d_amount <> IFNULL(o.c_amount, 0)
          OR p.e_amount <> p.c_amount - p.d_amount OR p.g_amount <> p.e_amount + p.f_amount
          OR p.payable_amount <> p.g_amount - p.h_amount
          OR p.h_amount <> (SELECT IFNULL(SUM(d.amount), 0) FROM construction_payment_deduction d
            WHERE d.payment_id = p.id AND d.deleted_at IS NULL)
          OR p.a_amount <> (SELECT IFNULL(SUM(l.cum_amount), 0) FROM construction_payment_line l
            WHERE l.payment_id = p.id AND l.deleted_at IS NULL)
          OR p.b_amount <> IFNULL(o.b_amount, 0) + (SELECT IFNULL(SUM(e.amount), 0)
            FROM construction_payment_escalation e
            WHERE e.payment_id = p.id AND e.deleted_at IS NULL))`
    ),
  },
  {
    name: "6: a lump sum's percent never goes back or past the whole",
    check: none(
      `SELECT p.no, l.period_qty, l.cum_qty FROM construction_payment_line l
        JOIN construction_payment p ON p.id = l.payment_id AND p.deleted_at IS NULL
        JOIN construction_contract k ON k.id = p.contract_id AND k.kind = 'lump_sum'
        WHERE l.deleted_at IS NULL AND (l.period_qty < 0 OR l.cum_qty > 1000000)`
    ),
  },
  {
    name: "a deduction gives back no more than it took",
    check: none(
      `SELECT p.contract_id, IIF(d.refund_of = '', d.label, d.refund_of) AS of, SUM(d.amount) AS kept
        FROM construction_payment_deduction d
        JOIN construction_payment p ON p.id = d.payment_id AND ${APPROVED}
        WHERE d.deleted_at IS NULL GROUP BY 1, 2 HAVING kept < 0`
    ),
  },
  {
    name: "a month put off is paid once",
    check: none(
      `SELECT e.settles_id, COUNT(*) AS times FROM construction_payment_escalation e
        JOIN construction_payment p ON p.id = e.payment_id AND ${APPROVED}
        WHERE e.settles_id IS NOT NULL AND e.deleted_at IS NULL
        GROUP BY e.settles_id HAVING times > 1`
    ),
  },
  {
    name: "a contract has one open payment, and none after its final one",
    check: none(
      `SELECT p.contract_id, SUM(p.status <> 'approved') AS open,
          MAX(IIF(p.kind = 'final', p.no, 0)) AS final, MAX(p.no) AS last
        FROM construction_payment p WHERE p.deleted_at IS NULL
        GROUP BY p.contract_id HAVING open > 1 OR (final > 0 AND final <> last)`
    ),
  },
  {
    // The day is another in every state: the middle of a month, and its end, when a period is over.
    name: "a past day's ledger is what the file of that day gives",
    check: (world) =>
      world.jobs.flatMap(({ id }, index) => {
        const [{ count }] = all<{ count: number }>(
          world,
          "SELECT COUNT(*) AS count FROM construction_measurement"
        ) as [{ count: number }];
        const at0 = (count + index) % MONTHS.length;
        const last = LAST_DAYS[at0] as number;
        const day = `2026-${MONTHS[at0] as string}-${String(count % 2 === 0 ? last : 15)}`;
        const figures = (until: string): string =>
          JSON.stringify(
            world.host
              .call<LedgerLine[]>("ledger.build", { contract: id, until })
              .map(({ cum, measurements, period, prev }) => [
                prev,
                period,
                cum,
                measurements.map(({ code, is_paid, part }) => [
                  code,
                  is_paid,
                  part,
                ]),
              ])
          );
        const now = figures(day);
        const then = fileOf(world, day, () => figures("2026-12-23"));
        return now === then ? [] : [`${day}: ${now} is not ${then}`];
      }),
  },
  {
    // What the reports and the contract's page say is what the payments came to.
    name: "the work month by month comes to what is approved",
    check: (world) =>
      world.jobs.flatMap(({ id }) => {
        const months = world.host.call<{ actual_total: number | null }[]>(
          "payment.scheduleVariance",
          { contract: id }
        );
        const ledger = world.host.call<Row[]>("ledger.build", {
          contract: id,
          until: "2026-12-23",
        });
        const made = months.at(-1)?.actual_total ?? 0;
        const contract = world.host.call<Row>("contract.contract:get", id);
        const total = ledger.reduce(
          (sum, line) =>
            sum +
            Number(
              contract["kind"] === "lump_sum"
                ? (BigInt(contract["amount"] as number) *
                    BigInt(line["weight"] as number) *
                    BigInt(line["cum"] as number) +
                    500_000_000_000n) /
                    1_000_000_000_000n
                : half(
                    BigInt(line["cum"] as number) *
                      BigInt(line["unit_price"] as number)
                  )
            ),
          0
        );
        return made === total
          ? []
          : [`${String(made)} is not ${String(total)}`];
      }),
  },
];

/** A quantity times a price (both ten-thousandths) in kuruş, half away from zero. */
const half = (product: bigint): bigint =>
  product < 0n
    ? -((-product + 500_000n) / 1_000_000n)
    : (product + 500_000n) / 1_000_000n;

const run = (steps: readonly WorldStep[], log?: (line: string) => void) =>
  runWorld<World>({
    steps,
    setup,
    exec: (world, { draws, op }) => (STEPS[op] as Step)(world, draws),
    invariants: INVARIANTS,
    teardown: ({ host }) => {
      host.close();
    },
    ...(log === undefined ? {} : { log }),
  });

describe("S13: random worlds keep section 3.4's promises", () => {
  it("keeps every invariant over 200 seeds", () => {
    expect(
      checkWorlds({
        seeds: Array.from(
          { length: Number(process.env["SEEDS"] ?? 200) },
          (_, index) => index + 1
        ),
        length: 50,
        // A payment is worked out and approved more often than it is dropped.
        ops: [
          ...Object.keys(STEPS),
          "measure",
          "measure",
          "open",
          "calculate",
          "calculate",
          "approve",
          "approve",
        ],
        run,
      })
    ).toEqual([]);
  }, 600_000);

  it("reaches the approval, or it would prove nothing", () => {
    const answers: string[] = [];
    for (let seed = 1; seed <= 5; seed += 1)
      checkWorlds({
        seeds: [seed],
        length: 50,
        ops: [
          ...Object.keys(STEPS),
          "measure",
          "open",
          "calculate",
          "calculate",
          "approve",
        ],
        run: (steps) =>
          run(steps, (line) => {
            if (/\bapprove\b/.test(line)) answers.push(line);
          }),
      });
    expect(answers.filter((line) => /ok/.test(line)).length).toBeGreaterThan(5);
  });
});
