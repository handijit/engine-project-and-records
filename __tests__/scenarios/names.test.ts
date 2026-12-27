// A firm given another name is called by it everywhere at once; the papers of an approved payment
// keep the name they were approved with.
import { createDataContext, createStore } from "@handijitcom/data/sqlite";
import type { SqlConnection } from "@handijitcom/data/sqlite";
import { PARTY_MODULE } from "@handijitcom/domain-party/sqlite";
import { expect, it } from "vitest";

import { four, openSite } from "../support/construction";
import type { Row } from "../support/construction";

const OLD = "Usta Duvar";
const NEW = "Yeni Usta Yapı";
/** The step of domain-party 1.25.2, which calls the accounts of an older file as their cards are. */
const alignFirmNames = PARTY_MODULE.steps[11] as (db: SqlConnection) => void;

/** A works with a subcontractor: one payment approved, the next open, a measurement waiting. */
const openWorks = () => {
  const site = openSite();
  site.call("shell.day.start");
  const firm = site.firm(OLD, "subcontractor");
  const main = site.contract();
  const walls = site.contract({
    name: "Duvar işi",
    role: "subcontract",
    parent: main.id,
    contractor: firm.id,
    is_public: false,
  });
  const lineOf = (contract: Row): Row =>
    site.add("contract.line", {
      contract: contract.id,
      group_name: "Bina",
      code: "D.1",
      description: "Duvar",
      unit: "m²",
      contract_qty: four(100),
      unit_price: four(10),
    });
  const wall = lineOf(main);
  lineOf(walls);
  const measure = (measured_on: string, isApproved: boolean): void => {
    const { id } = site.add("measurement.measurement", {
      contract: main.id,
      line: wall.id,
      subcontract: walls.id,
      measured_on,
      qty: four(5),
    });
    if (isApproved)
      site.call("measurement.review", { isApproved: true, ids: [id] });
  };
  const pay = (period_end: string): Row =>
    site.add("payment.payment", { contract: walls.id, period_end });
  measure("2026-06-20", true);
  const approved = pay("2026-06-30");
  site.call("payment.approve", {
    id: approved.id,
    isDeductionsConfirmed: true,
  });
  measure("2026-07-20", true);
  const open = pay("2026-07-31");
  measure("2026-08-20", false);
  const paper = (id: string): string =>
    site.call<{ html: string }>("outputs.render", {
      output: "sub-payment",
      record: id,
    }).html;
  /** What says the firm's name, by its channel. */
  const said = (): Record<string, unknown> => ({
    contracts: site.list("contract.contract"),
    contract: site.get("contract.contract", walls.id),
    measurements: site.list("measurement.measurement"),
    payments: site.list("payment.payment"),
    sheet: site.call("payment.sheet", { id: open.id }),
    context: site.call("measurement.context", { contract: main.id }),
    ledger: site.call("ledger.build", {
      contract: main.id,
      until: "2026-12-31",
    }),
    today: site.call("dashboard.today"),
    waiting: site.call("dashboard.report.page", {
      id: "waiting-measurements",
      request: {},
    }),
    choices: site.call("dashboard.report.get", { id: "payment-summary" }),
    paper: paper(open.id),
  });
  return { approved, firm, paper, said, site };
};
/** The channels that say a name. */
const saying = (all: Record<string, unknown>, name: string): string[] =>
  Object.keys(all).filter((key) => JSON.stringify(all[key]).includes(name));

it("calls a firm by its new name everywhere but on an approved paper", () => {
  const { approved, firm, paper, said, site } = openWorks();
  const kept = paper(approved.id);
  expect(kept).toContain(OLD);
  const before = said();
  expect(saying(before, OLD)).toEqual(Object.keys(before));

  site.change("party.account", firm, { name: NEW });

  const after = said();
  expect(saying(after, OLD)).toEqual([]);
  expect(saying(after, NEW)).toEqual(Object.keys(after));
  expect(paper(approved.id)).toBe(kept);
  expect(site.list("contract.contract", { search: "yeni usta" }).total).toBe(1);
});

it("puts a file right whose firms were renamed before", () => {
  const { approved, firm, paper, said, site } = openWorks();
  const kept = paper(approved.id);
  const { data } = site.engine();
  // As an earlier version did: the card alone.
  const contacts = createStore(
    data,
    PARTY_MODULE.tables?.find(({ name }) => name === "party_contact") as never
  );
  const [card] = contacts.list({ where: "name = ?", params: [OLD] }) as [Row];
  contacts.update(card.id, card.version, { name: NEW });
  expect(saying(said(), OLD)).not.toEqual([]);

  alignFirmNames(data.db);

  expect(saying(said(), OLD)).toEqual([]);
  expect(site.get("party.account", firm.id)["name"]).toBe(NEW);
  expect(paper(approved.id)).toBe(kept);
  expect(createDataContext(data.db).journal.verify().ok).toBe(true);
  // Once is enough: run again it writes nothing.
  const seq = data.journal.lastSeq();
  alignFirmNames(data.db);
  expect(data.journal.lastSeq()).toBe(seq);
});
