import { watchScans } from "@handijitcom/engine-kit/testing";
import { CONSTRUCTION_SAMPLE } from "@handijitcom/engine-project-and-records/sqlite";
import { expect, it } from "vitest";

import { openSite } from "../support/construction";

/**
 * The tables an office of some years has ten thousands of rows in. The contracts and their lines are
 * looked through for a searched word once each, not again for each of their measurements.
 */
const GROWING = [
  "construction_analysis_line",
  "construction_estimate_line",
  "construction_item",
  "construction_measurement",
  "construction_payment",
  "construction_payment_deduction",
  "construction_payment_escalation",
  "construction_payment_line",
  "construction_quantity_line",
];

it(
  "reads no growing table whole in a month's work",
  { timeout: 60_000 },
  () => {
    const site = openSite({ sector: { sample: CONSTRUCTION_SAMPLE } });
    const watch = watchScans(site.engine().data.db, GROWING);
    // The sample prices, estimates, measures, approves and pays.
    site.call("sample.load");

    const [contract] = site.list("contract.contract", {
      filters: { role: ["main"] },
    }).rows;
    const id = contract?.id;
    for (const search of ["", "duvar"])
      for (const channel of [
        "contract.contract",
        "estimate.estimate",
        "measurement.measurement",
        "payment.payment",
        "pricebook.item",
      ])
        site.list(channel, { search });
    for (const channel of [
      "contract.sheet",
      "contract.terms",
      "measurement.context",
      "payment.next",
      "payment.scheduleVariance",
      "payment.subCompare",
    ])
      site.call(channel, { contract: id });
    site.call("ledger.build", { contract: id, until: "2026-12-31" });
    site.call("dashboard.today");
    for (const { id: payment } of site.list("payment.payment").rows)
      site.call("payment.sheet", { id: payment });

    expect(watch.findings()).toEqual([]);
  }
);
