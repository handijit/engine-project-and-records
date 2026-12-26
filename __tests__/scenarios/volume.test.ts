// S11 and what a large contractor's file asks: a contract of 2,000 lines, 30 contracts, 60,000
// measurements and three institutions' price lists. Run by hand (`VOLUME=1 npx vitest run volume`).
import { performance } from "node:perf_hooks";

import type { PaymentSheet } from "@handijitcom/engine-project-and-records";
import { initialValues } from "@handijitcom/report";
import type { ReportDefinition } from "@handijitcom/report";
import { expect, it } from "vitest";

import { four, openSite } from "../support/construction";
import type { Row } from "../support/construction";

const LINES = Number(process.env["VOLUME_LINES"] ?? 2_000);
const CONTRACTS = Number(process.env["VOLUME_CONTRACTS"] ?? 30);
const MEASUREMENTS = Number(process.env["VOLUME_MEASUREMENTS"] ?? 60_000);
const ITEMS = Number(process.env["VOLUME_ITEMS"] ?? 45_000);
const ESTIMATED = Number(process.env["VOLUME_ESTIMATED"] ?? 2_000);
/** What an estimate's items are made of: so many of them share so many materials and works. */
const PARTS = 5;
const COMPONENTS = 300;
const PART_KINDS = ["material", "labour", "machine"];
const WORKS = ["kazı", "beton", "duvar", "sıva", "boya", "demir", "kalıp"];
/** Of the measurements, one in so many still waits for its approval. */
const WAITING = 500;
const MONTHS = ["06", "07", "08", "09", "10", "11"];
const say = (text: string): void => {
  process.stdout.write(`${text}\n`);
};

it(
  "works a payment of a large contract out and answers its screens in time",
  { timeout: 600_000 },
  () => {
    const site = openSite();
    site.call("shell.day.start");
    const { data } = site.engine();
    const { db } = data;
    const started = performance.now();
    const lists = [2024, 2025, 2026].map((year) => site.priceList({ year }));
    const items = lists.map((list) => site.item(list, "Ö.1", 10));
    const contracts = Array.from({ length: CONTRACTS }, (_, index) =>
      site.contract({
        name: `${String(index + 1)}. okul binası`,
        amount: 100_000_000_000,
        price_escalation: true,
        base_index_month: "02.2026",
        advance_amount: 10_000_000_000,
        advance_recovery_rate: 1_500,
      })
    );
    const [large] = contracts as [Row];
    const first = contracts.map((contract) =>
      site.add("contract.line", {
        contract: contract.id,
        group_name: "Bina",
        code: "A.0",
        description: "Şantiye kurulması",
        unit: "m²",
        contract_qty: four(1_000),
        unit_price: four(12.3456),
      })
    );
    for (const contract of contracts) {
      site.call("contract.applyDeductionTemplate", {
        contract: contract.id,
        template: "public_2025",
      });
      site.call("contract.saveCoefficients", {
        contract: contract.id,
        rows: [{ symbol: "a", index_name: "Endeks", coef: 1_000_000 }],
      });
    }
    for (const [at, month] of ["02", ...MONTHS].entries())
      site.add("pricebook.index-value", {
        index_name: "Endeks",
        month: `${month}.2026`,
        value: 1_000_000_000 + at * 7_654_321,
      });
    /** Writes copies of a row a service wrote, each with its own values. */
    const copies = (
      table: string,
      from: Row,
      rows: Iterable<Readonly<Record<string, string | number>>>
    ): void => {
      const like = db
        .prepare(`SELECT * FROM ${table} WHERE id = ?`)
        .get(from.id) as Record<string, string | number | null>;
      const columns = Object.keys(like);
      const insert = db.prepare(
        `INSERT INTO ${table} (${columns.join(", ")}) VALUES (${columns.map(() => "?").join(", ")})`
      );
      for (const row of rows) {
        const made = { ...like, id: crypto.randomUUID(), ...row };
        insert.run(
          ...columns.map((column) => (made as typeof like)[column] ?? null)
        );
      }
    };
    db.exec("BEGIN");
    for (const [at, item] of items.entries())
      copies(
        "construction_item",
        item,
        Array.from({ length: Math.floor(ITEMS / 3) }, (_, index) => ({
          code: `${String(10 + (index % 20))}.${String(index)}`,
          code_key: `${String(10 + (index % 20))}.${String(index)}`,
          description: `${WORKS[index % 7] ?? ""} işi ${String(index)}`,
          search: `${String(10 + (index % 20))}.${String(index)} ${WORKS[index % 7] ?? ""} isi ${String(at)}`,
        }))
      );
    const lines: { contract: string; id: string }[] = [];
    for (const [at, contract] of contracts.entries())
      copies(
        "construction_contract_line",
        first[at] as Row,
        Array.from({ length: at === 0 ? LINES - 1 : 100 }, (_, index) => {
          const id = crypto.randomUUID();
          lines.push({ contract: contract.id, id });
          const code = `P.${String(index).padStart(5, "0")}`;
          return {
            id,
            code,
            code_key: code,
            description: `${WORKS[index % 7] ?? ""} işi`,
            search: `${code.toLowerCase()} ${WORKS[index % 7] ?? ""}`,
            unit_price: 101_237 + index * 13,
            sort_order: index + 1,
          };
        })
      );
    db.exec("COMMIT");
    const seed = site.add("measurement.measurement", {
      contract: large.id,
      line: (first[0] as Row).id,
      measured_on: "2026-06-10",
      qty: four(1.2345),
    });
    site.call("measurement.review", { isApproved: true, ids: [seed.id] });
    db.exec("BEGIN");
    copies(
      "construction_measurement",
      seed,
      (function* () {
        for (let index = 0; index < MEASUREMENTS; index += 1) {
          const line = lines[index % lines.length] as (typeof lines)[0];
          const code = `ATŞ-9${String(index).padStart(6, "0")}`;
          yield {
            code,
            code_key: code,
            search: code.toLowerCase(),
            contract_id: line.contract,
            contract_line_id: line.id,
            qty: 10_000 + (index % 977) * 7,
            measured_on: `2026-${MONTHS[Math.floor(index / lines.length) % 6] ?? ""}-${String(1 + (index % 28)).padStart(2, "0")}`,
          };
        }
      })()
    );
    db.exec("COMMIT");
    say(`written in ${((performance.now() - started) / 1_000).toFixed(0)} s`);

    const timed = <T>(name: string, limit: number, run: () => T): T => {
      const from = performance.now();
      const value = run();
      const taken = performance.now() - from;
      say(`${name}: ${taken.toFixed(0)} ms (${String(limit)})`);
      expect.soft(taken, name).toBeLessThanOrEqual(limit);
      return value;
    };
    // A payment a month, each of the month's thousands of measurements.
    for (const month of MONTHS) {
      const payment = site.add("payment.payment", {
        contract: large.id,
        period_end: `2026-${month}-28`,
      });
      const sheetOf = (): PaymentSheet =>
        site.call<PaymentSheet>("payment.sheet", { id: payment.id });
      const calculated = () =>
        expect(
          site.problem("payment.calculate", { id: payment.id })
        ).toBeUndefined();
      timed(`${month}: worked out`, 5_000, calculated);
      const once = timed(`${month}: its page`, 1_000, sheetOf);
      expect(once.lines).toHaveLength(LINES);
      calculated();
      // To the kuruş, twice.
      expect(sheetOf().lines).toEqual(once.lines);
      expect(sheetOf().deductions).toEqual(once.deductions);
      timed(`${month}: approved`, 5_000, () =>
        site.call("payment.approve", {
          id: payment.id,
          isDeductionsConfirmed: true,
        })
      );
    }

    // An estimate of thousands of items, each with its analysis, and two revisions of it.
    const [list] = lists.slice(-1) as [Row];
    const wood = site.item(list, "M.1", 10, { kind: "material" });
    site.add("pricebook.new-price", {
      code: "YBF-1",
      description: "Ahşap kaplama",
      unit: "m²",
      overhead_rate: 2_500,
      lines: [{ item: wood.id, qty: four(1.05) }],
    });
    const estimate = site.add("estimate.estimate", {
      name: "Okul binası",
      price_list: list.id,
    });
    const line = site.add("estimate.line", {
      estimate: estimate.id,
      group_name: "Bina",
      item: (items[2] as Row).id,
      qty: four(12.5),
    });
    const analysis = db
      .prepare("SELECT id FROM construction_analysis_line")
      .get() as Row;
    const components = Array.from({ length: COMPONENTS }, () =>
      crypto.randomUUID()
    );
    db.exec("BEGIN");
    copies(
      "construction_item",
      wood,
      components.map((id, at) => ({
        id,
        code: `R.${String(at)}`,
        code_key: `R.${String(at)}`,
        kind: PART_KINDS[at % PART_KINDS.length] ?? "",
      }))
    );
    const estimated = db
      .prepare(
        `SELECT id FROM construction_item WHERE price_list_id = ? AND kind = 'item' AND id <> ?
          ORDER BY code_key LIMIT ?`
      )
      .all(list.id, (items[2] as Row).id, ESTIMATED - 1) as Row[];
    copies(
      "construction_estimate_line",
      line,
      estimated.map(({ id }, at) => ({
        item_id: id,
        group_name: `${WORKS[at % 7] ?? ""} işleri`,
        qty: four(1 + (at % 90)),
        sort_order: at + 1,
      }))
    );
    copies(
      "construction_analysis_line",
      analysis,
      estimated.flatMap(({ id }, at) =>
        Array.from({ length: PARTS }, (_, part) => ({
          item_id: id,
          component_item_id: components[(at + part * 7) % COMPONENTS] ?? "",
          qty: four(1.05 + part),
          sort_order: part,
        }))
      )
    );
    db.exec("COMMIT");
    let revision = estimate.id;
    for (let turn = 0; turn < 2; turn += 1) {
      revision = site.call<Row>("estimate.revise", { estimate: revision }).id;
      // Every fifth quantity changes.
      db.prepare(
        `UPDATE construction_estimate_line SET qty = qty + 10000,
          amount = CAST(ROUND((qty + 10000) * unit_price / 1000000.0) AS INTEGER)
          WHERE estimate_id = ? AND sort_order % 5 = ?`
      ).run(revision, turn);
    }
    const rowsOf = (id: string, filters: object): number =>
      site.call<{ total: number }>("dashboard.report.page", {
        id,
        request: { grouping: null, filters },
      }).total;
    expect(rowsOf("revision-difference", { revision, is_changed: true })).toBe(
      ESTIMATED / 5
    );
    expect(rowsOf("estimate-materials", { estimate: revision })).toBe(
      COMPONENTS
    );

    // A few still wait, among all that was approved.
    db.exec(
      `UPDATE construction_measurement SET status = 'entered' WHERE rowid % ${String(WAITING)} = 0`
    );
    const page =
      (channel: string, query: object = {}) =>
      (): unknown =>
        site.call(`${channel}:list`, { limit: 100, ...query });
    const report =
      (id: string, filters: object = {}) =>
      (): unknown =>
        site.call("dashboard.report.page", { id, request: { filters } });
    const of = { contract: large.id };
    const reads: readonly [string, number, () => unknown][] = [
      ["today", 1_000, () => site.call("dashboard.today")],
      ["search", 150, () => site.call("shell.search", { text: "beton" })],
      [
        "search, a number",
        150,
        () => site.call("shell.search", { text: "12.1" }),
      ],
      ["contracts", 300, page("contract.contract")],
      ["measurements", 300, page("measurement.measurement")],
      [
        "measurements, searched",
        300,
        page("measurement.measurement", { search: "beton" }),
      ],
      ["payments", 300, page("payment.payment")],
      ["items", 300, page("pricebook.item")],
      ["items, searched", 300, page("pricebook.item", { search: "beton 12" })],
      ["the contract's lines", 500, () => site.call("contract.sheet", of)],
      [
        "the green ledger",
        1_000,
        () => site.call("ledger.build", { ...of, until: "2026-12-23" }),
      ],
      ["variance", 1_000, () => site.call("payment.scheduleVariance", of)],
      ["comparison", 1_000, () => site.call("payment.subCompare", of)],
      ["report: payments", 1_000, report("payment-summary", of)],
      ["report: lines", 1_000, report("line-progress", of)],
      [
        "report: contracts",
        1_000,
        report("contract-totals", { role: "Ana sözleşme" }),
      ],
      ["report: waiting", 1_000, report("waiting-measurements")],
    ];
    // Every report as a plain list in the order it opens with, and through each of its filters by
    // itself: a page is read by the index of its order, so the few rows a filter keeps may cost all.
    const plain = site
      .call<{ reports: { id: string }[] }[]>("dashboard.report.list")
      .flatMap((group) => group.reports)
      .flatMap(({ id }): [string, number, () => unknown][] => {
        const { definition } = site.call<{ definition: ReportDefinition }>(
          "dashboard.report.get",
          { id }
        );
        const { filters: known = [], title } = definition;
        const opens = {
          ...initialValues(definition, "2026-12-23"),
          ...(known.some(({ key }) => key === "contract") ? of : {}),
        };
        const narrow = known.flatMap((filter): [string, object][] => {
          if (filter.type === "boolean")
            return [[`, ${filter.label}`, { [filter.key]: true }]];
          return filter.type === "choice" &&
            !["contract", "estimate", "revision"].includes(filter.key)
            ? (filter.options ?? []).map(({ label, value }) => [
                `, ${label}`,
                { [filter.key]: value },
              ])
            : [];
        });
        return [["", {}] as [string, object], ...narrow].map(
          ([words, filters]) => [
            `plain ${title}${words}`,
            1_000,
            () =>
              site.call("dashboard.report.page", {
                id,
                request: { grouping: null, filters: { ...opens, ...filters } },
              }),
          ]
        );
      });
    // The better of three: a busy computer is not the program's slowness.
    for (const [name, limit, run] of [...reads, ...plain]) {
      const taken = Math.min(
        ...[1, 2, 3].map(() => {
          const from = performance.now();
          run();
          return performance.now() - from;
        })
      );
      say(`${name}: ${taken.toFixed(0)} ms (${String(limit)})`);
      expect.soft(taken, name).toBeLessThanOrEqual(limit);
    }
  }
);
