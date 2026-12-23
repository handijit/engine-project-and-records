import { expect, it } from "vitest";

import { four, openSite } from "../support/construction";
import type { Values } from "../support/construction";

/** A phone as people type it, and its last four digits. */
const TYPED = [
  "0532 555 12 34",
  "05325551234",
  "+90 532 555 12 34",
  "555 12 34",
  "1234",
];

/** Two firms with a phone, the works each has, and others beside them that no phone here finds. */
const openPhones = () => {
  const site = openSite();
  site.call("shell.day.start");
  const firm = (name: string, kind: string, phone: string) =>
    site.add("party.account", { name, kind, phone });
  const employer = firm("Örnek Belediyesi", "administration", "0212 444 56 78");
  const mason = firm("Usta Duvar", "subcontractor", "0532 555 12 34");
  const other = firm("Boya Ekibi", "subcontractor", "0533 666 98 76");
  const main = site.contract({ employer: employer.id });
  const elsewhere = site.contract({ name: "Yol" });
  const sub = (name: string, contractor: string) =>
    site.contract({
      name,
      role: "subcontract",
      parent: main.id,
      contractor,
      is_public: false,
    });
  const walls = sub("Duvar işi", mason.id);
  sub("Boya işi", other.id);
  const lineOf = (contract: string) =>
    site.add("contract.line", {
      contract,
      group_name: "Bina",
      code: "D.1",
      description: "Duvar",
      unit: "m²",
      contract_qty: four(100),
      unit_price: four(10),
    });
  const measure = (contract: string, line: string, more: Values = {}) => {
    const row = site.add("measurement.measurement", {
      contract,
      line,
      measured_on: "2026-06-20",
      qty: four(5),
      ...more,
    });
    site.call("measurement.review", { isApproved: true, ids: [row.id] });
    return row;
  };
  const wall = lineOf(main.id);
  lineOf(walls.id);
  const given = measure(main.id, wall.id, { subcontract: walls.id });
  const own = measure(main.id, wall.id);
  measure(elsewhere.id, lineOf(elsewhere.id).id);
  const pay = (contract: string) =>
    site.add("payment.payment", { contract, period_end: "2026-06-30" });
  const payments = { main: pay(main.id), walls: pay(walls.id) };
  pay(elsewhere.id);
  const found = (channel: string, search: string, more: Values = {}) =>
    site
      .list(channel, { search, ...more })
      .rows.map(({ id }) => id)
      .toSorted();
  return {
    site,
    found,
    employer,
    mason,
    main,
    walls,
    given,
    own,
    payments,
  };
};

it.each(TYPED)("every list finds a subcontractor by %s", (typed) => {
  const { found, given, mason, payments, site, walls } = openPhones();
  expect(found("party.account", typed)).toEqual([mason.id]);
  expect(found("contract.contract", typed)).toEqual([walls.id]);
  expect(
    found("contract.contract", typed, { filters: { role: ["subcontract"] } })
  ).toEqual([walls.id]);
  expect(found("measurement.measurement", typed)).toEqual([given.id]);
  expect(found("payment.payment", typed)).toEqual([payments.walls.id]);
  // The search in the top bar goes to the work and to the measurement.
  expect(
    site
      .call<{ id: string }[]>("shell.search", { text: typed })
      .map(({ id }) => id)
  ).toEqual(expect.arrayContaining([walls.id, given.id]));
});

it.each(["0212 444 56 78", "444 56 78", "5678"])(
  "every list finds an employer by %s",
  (typed) => {
    const { employer, found, given, main, own, payments } = openPhones();
    expect(found("party.account", typed)).toEqual([employer.id]);
    expect(found("contract.contract", typed)).toEqual([main.id]);
    expect(found("measurement.measurement", typed)).toEqual(
      [given.id, own.id].toSorted()
    );
    expect(found("payment.payment", typed)).toEqual([payments.main.id]);
  }
);
