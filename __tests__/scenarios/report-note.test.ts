import { CONSTRUCTION_SAMPLE } from "@handijitcom/engine-project-and-records/sqlite";
import { describe, expect, it } from "vitest";

import { openSite } from "../support/construction";

describe(
  "the note under a report of approved payments",
  { timeout: 60_000 },
  () => {
    it.each(["payment-summary", "deductions"])(
      "says in %s how many payments wait, and nothing when none does",
      (id) => {
        const site = openSite({ sector: { sample: CONSTRUCTION_SAMPLE } });
        site.call("sample.load");
        const waiting = site
          .list("payment.payment", { limit: 50 })
          .rows.find(({ status }) => status !== "approved");
        const noteOf = (filters: object): string | null | undefined =>
          site.call<{ note?: string | null }>("dashboard.report.page", {
            id,
            request: {
              filters: { contract: waiting?.["contract"], ...filters },
            },
          }).note;
        const end = waiting?.["period_end"] as string;
        const said = "Onay bekleyen 1 hakediş toplama girmedi.";
        expect(noteOf({})).toBe(said);
        expect(noteOf({ period: { from: end, to: end } })).toBe(said);
        // It is of a later period than the one asked for.
        expect(
          noteOf({ period: { from: "2020-01-01", to: "2020-12-31" } }) ?? null
        ).toBeNull();
        site.call("payment.approve", {
          id: waiting?.id,
          isDeductionsConfirmed: true,
        });
        expect(noteOf({}) ?? null).toBeNull();
      }
    );
  }
);
