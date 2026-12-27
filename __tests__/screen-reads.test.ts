// A form or a page that waits for its reads stays shut when one of them is refused: the data process answers
// each read the forms and the records' pages wait for, asked as they ask it, over the sample's works.
import { MEASUREMENT_TARGET } from "@handijitcom/engine-project-and-records";
import { CONSTRUCTION_SAMPLE } from "@handijitcom/engine-project-and-records/sqlite";
import { expect, test } from "vitest";

import { openSite } from "./support/construction";
import type { Values } from "./support/construction";

test(
  "the reads the forms and the pages wait for are answered",
  { timeout: 60_000 },
  () => {
    const site = openSite({ sector: { sample: CONSTRUCTION_SAMPLE } });
    site.call("sample.load");
    const lists: [string, Values][] = [
      ["pricebook.price-list:list", { limit: 200 }],
      [
        "estimate.estimate:list",
        { filters: { status: ["draft"] }, limit: 200 },
      ],
      [
        "contract.contract:list",
        {
          filters: { status: ["active", "provisional_accepted"] },
          sort: { field: "code", direction: "asc" },
          limit: 200,
        },
      ],
    ];
    const { rows } = site.list("contract.contract", { limit: 200 });
    expect(rows.length).toBeGreaterThan(1);
    // A job that is over is opened as one that goes on.
    const [over] = rows;
    site.call("contract.status", {
      contract: over?.id,
      status: "terminated",
      on: "2026-12-23",
    });
    const refused = [
      ...lists,
      ...rows.flatMap(({ id }): [string, Values][] => [
        ["measurement.context", { contract: id }],
        ["payment.next", { contract: id }],
        ["contract.sheet", { contract: id }],
        ["contract.terms", { contract: id }],
        ["contract.opening", { contract: id }],
      ]),
      ...site
        .list("estimate.estimate", { limit: 200 })
        .rows.flatMap(({ id }): [string, Values][] => [
          ["estimate.sheet", { estimate: id }],
          ["estimate.revisions", { estimate: id }],
          ["estimate.materials", { estimate: id }],
        ]),
      ...site
        .list("measurement.measurement", { limit: 200 })
        .rows.map(({ id }): [string, Values] => [
          "quantity.get",
          { type: MEASUREMENT_TARGET, id },
        ]),
      ...site
        .list("payment.payment", { limit: 200 })
        .rows.map(({ id }): [string, Values] => ["payment.sheet", { id }]),
    ].flatMap(([channel, input]) => {
      const problem = site.problem(channel, input);
      return problem === undefined ? [] : [{ channel, input, problem }];
    });
    expect(refused).toEqual([]);
  }
);
