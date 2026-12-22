// "Geri al" beside a done message keeps its word: every operation that names what it takes back is
// done here on the sample's own rows and taken back, and the file is as it was. An approval names
// nothing: a payment is closed for good.
import { dataTables } from "@handijitcom/engine-kit/testing";
import { CONSTRUCTION_SAMPLE } from "@handijitcom/engine-project-and-records/sqlite";
import { omit } from "@handijitcom/engine-project-and-records";
import { expect, it } from "vitest";

import { four, openSite } from "../support/construction";
import type { Row, Site, Values } from "../support/construction";

const SOURCES = import.meta.glob<string>("../../lib/sqlite/modules/*.ts", {
  query: "?raw",
  import: "default",
  eager: true,
});

/** The file's rows that stand, without what every write counts up. */
const fileOf = (site: Site): unknown => {
  const { db } = site.engine().data;
  return Object.fromEntries(
    dataTables(db)
      .filter((table) => !table.startsWith("data_"))
      .map((table) => [
        table,
        (db.prepare(`SELECT * FROM "${table}"`).all() as Values[])
          .filter((row) => (row["deleted_at"] ?? null) === null)
          .map((row) => JSON.stringify(omit(row, "updated_at", "version")))
          .sort(),
      ])
  );
};
const one = (site: Site, channel: string, filters: Values): Row =>
  site.list(channel, { filters, limit: 200 }).rows[0] as Row;
const main = (site: Site): Row =>
  one(site, "contract.contract", { role: ["main"] });
/** The electric works: a subcontract nothing is paid of. */
const unpaid = (site: Site): Row =>
  site
    .list("contract.contract", { limit: 200 })
    .rows.find(({ name }) => String(name).startsWith("Elektrik")) as Row;
const draft = (site: Site): Row =>
  one(site, "estimate.estimate", { status: ["draft"] });
const waiting = (site: Site, status: string): Row =>
  one(site, "measurement.measurement", { status: [status] });
const opening = (site: Site): void => {
  const contract = unpaid(site).id;
  const [line] = site.call<Row[]>("contract.sheet", { contract }) as [Row];
  // A third of a lump sum, half of it done.
  const a = Math.round(
    ((unpaid(site)["amount"] as number) * (line["weight"] as number)) /
      2_000_000
  );
  site.call("contract.importPriorCumulatives", {
    contract,
    no: 2,
    periodEnd: "2026-07-31",
    a,
    b: 0,
    advance: 0,
    lines: [{ line: line.id, done: four(50) }],
  });
};

/** What is done, by the operation's channel; `before` it, what it needs. */
const CASES: Readonly<
  Record<
    string,
    {
      readonly before?: (site: Site) => void;
      readonly run: (site: Site) => void;
    }
  >
> = {
  "quantity.save": {
    run: (site) =>
      site.call("quantity.save", {
        owner: {
          type: "construction.measurement",
          id: waiting(site, "entered").id,
        },
        lines: [
          {
            description: "Koridor",
            floor: "",
            count: four(1),
            length: four(12),
            width: null,
            height: four(3),
            is_deduction: false,
          },
        ],
      }),
  },
  "payment.calculate": {
    run: (site) => {
      const { id } = one(site, "payment.payment", { status: ["calculated"] });
      site.call("payment.calculate", {
        id,
        extras: [
          { kind: "penalty", label: "Ceza", amount: 5_000, note: "Gecikme" },
        ],
      });
    },
  },
  "contract.status": {
    run: (site) =>
      site.call("contract.status", {
        contract: main(site).id,
        status: "provisional_accepted",
        on: "2026-12-20",
      }),
  },
  "contract.applyDeductionTemplate": {
    run: (site) =>
      site.call("contract.applyDeductionTemplate", {
        contract: unpaid(site).id,
        template: "public_2025",
      }),
  },
  "contract.confirmDeductions": {
    before: (site) =>
      site.call("contract.applyDeductionTemplate", {
        contract: unpaid(site).id,
        template: "public_2025",
      }),
    run: (site) =>
      site.call("contract.confirmDeductions", { contract: unpaid(site).id }),
  },
  "contract.saveCoefficients": {
    run: (site) =>
      site.call("contract.saveCoefficients", {
        contract: main(site).id,
        rows: [{ symbol: "a", index_name: "Tek endeks", coef: 1_000_000 }],
      }),
  },
  "contract.saveSchedule": {
    run: (site) =>
      site.call("contract.saveSchedule", {
        contract: main(site).id,
        rows: [{ month: "2026-12", planned_amount: 100 }],
      }),
  },
  "contract.importPriorCumulatives": { run: opening },
  "contract.removeOpening": {
    before: opening,
    run: (site) =>
      site.call("contract.removeOpening", { contract: unpaid(site).id }),
  },
  "estimate.revise": {
    run: (site) => site.call("estimate.revise", { estimate: draft(site).id }),
  },
  "estimate.reprice": {
    run: (site) => {
      const { id, price_list } = draft(site);
      site.call("estimate.reprice", { estimate: id, priceList: price_list });
    },
  },
  "estimate.toContract": {
    before: (site) => {
      site.contract({ name: "Yeni iş" });
    },
    run: (site) =>
      site.call("estimate.toContract", {
        estimate: draft(site).id,
        contract: site
          .list("contract.contract", { limit: 200 })
          .rows.find(({ name }) => name === "Yeni iş")?.id,
      }),
  },
  "measurement.submit": {
    run: (site) =>
      site.call("measurement.submit", { id: waiting(site, "entered").id }),
  },
  "measurement.review": {
    run: (site) =>
      site.call("measurement.review", {
        isApproved: true,
        ids: [waiting(site, "in_review").id],
      }),
  },
};

it("has a case for every operation that can be taken back", () => {
  const named = Object.values(SOURCES).flatMap((source) =>
    [...source.matchAll(/"([\w.]+)": operation\(\{(.*?)\brun:/gsu)]
      .filter(([, , head]) => /\bundo: /u.test(head as string))
      .map(([, channel]) => channel)
  );
  expect(named.sort()).toEqual(Object.keys(CASES).sort());
});

it.each(Object.entries(CASES))("%s is taken back", (_, { before, run }) => {
  const site = openSite({ sector: { sample: CONSTRUCTION_SAMPLE } });
  site.call("shell.day.start");
  site.call("sample.load");
  before?.(site);
  const was = fileOf(site);
  run(site);
  expect(fileOf(site)).not.toEqual(was);
  site.engine().undo.undo();
  expect(fileOf(site)).toEqual(was);
});
