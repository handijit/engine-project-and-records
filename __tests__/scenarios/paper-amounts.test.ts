import { expect, it } from "vitest";

import { four, openSite } from "../support/construction";
import type { Values } from "../support/construction";
import { kurusOf, paperRows, printedKurus } from "../support/paper";

/** Quantities and prices whose product is never whole kuruş. */
const LINES = [
  { code: "A.1", qty: 12.3457, price: 87.6543 },
  { code: "A.2", qty: 0.3333, price: 1_249.99 },
  { code: "A.3", qty: 1_234.5, price: 0.0725 },
];

/** Every line of a paper: the printed quantity at the printed price is the printed amount. */
const expectAmounts = (
  html: string,
  [qty, price, amount]: readonly [number, number, number]
): void => {
  const rows = paperRows(html).filter((cells) =>
    LINES.some(({ code }) => cells.includes(code))
  );
  expect(rows).toHaveLength(LINES.length);
  for (const cells of rows)
    expect(printedKurus(cells[amount] ?? "")).toBe(
      kurusOf(cells[qty] ?? "", cells[price] ?? "")
    );
};

it("quantity × unit price is the amount on every paper of a payment with VAT", () => {
  const site = openSite();
  site.call("shell.day.start");
  const contract = site.contract({ vat_rate: 2_000 });
  const measure = (measured_on: string, share: number): void => {
    const ids = lines.map(
      ({ id, qty }) =>
        site.add("measurement.measurement", {
          contract: contract.id,
          line: id,
          measured_on,
          qty: Math.round(four(qty) * share),
        }).id
    );
    site.call("measurement.review", { isApproved: true, ids });
  };
  const lines = LINES.map(({ code, price, qty }) => ({
    qty,
    ...site.add("contract.line", {
      contract: contract.id,
      group_name: "Bina",
      code,
      description: "İmalat",
      unit: "m²",
      contract_qty: four(qty),
      unit_price: four(price),
    }),
  }));
  site.call("contract.applyDeductionTemplate", {
    contract: contract.id,
    template: "public_2025",
  });
  site.call("contract.confirmDeductions", { contract: contract.id });
  const pay = (more: Values): string => {
    const { id } = site.add("payment.payment", {
      contract: contract.id,
      ...more,
    });
    site.call("payment.calculate", { id });
    return id;
  };
  const print = (output: string, record: string): string =>
    site.call<{ html: string }>("outputs.render", { output, record }).html;

  measure("2026-06-20", 0.37);
  const first = pay({ period_end: "2026-06-30" });
  expectAmounts(print("work-done-list", first), [4, 5, 8]);
  // The first payment's period is all there is: it holds for the period too.
  expectAmounts(print("work-done-list", first), [3, 5, 7]);
  site.call("payment.approve", { id: first });
  measure("2026-07-20", 0.41);
  const last = pay({ period_end: "2026-07-31", kind: "final" });
  expectAmounts(print("work-done-list", last), [4, 5, 8]);
  expectAmounts(print("sub-payment", last), [4, 5, 6]);
  // In the contract, and as made.
  expectAmounts(print("final-account", last), [2, 5, 6]);
  expectAmounts(print("final-account", last), [3, 5, 7]);
});

it("quantity × unit price is the amount on an estimate's papers and an analysis", () => {
  const site = openSite();
  const list = site.priceList();
  const estimate = site.add("estimate.estimate", { name: "Okul" });
  const items = LINES.map(({ code, price, qty }) => {
    const item = site.item(list, code, price);
    site.add("estimate.line", {
      estimate: estimate.id,
      group_name: "Bina",
      item: item.id,
      qty: four(qty),
    });
    return { item: item.id, qty: four(qty) };
  });
  const price = site.add("pricebook.new-price", {
    code: "YBF-01",
    description: "Rampa kaplaması",
    unit: "m²",
    overhead_rate: 2_500,
    lines: items,
  });
  const print = (output: string, record: string, params?: Values): string =>
    site.engine().outputs.render({
      output,
      record,
      ...(params === undefined ? {} : { params }),
    }).html;
  expectAmounts(print("estimate-summary", estimate.id), [2, 3, 4]);
  expectAmounts(
    print("bid-schedule", estimate.id, { isPriced: true }),
    [4, 5, 6]
  );
  expectAmounts(print("analysis", price.id), [2, 3, 4]);
});
