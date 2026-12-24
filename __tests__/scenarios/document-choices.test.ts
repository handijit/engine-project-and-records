import { CONSTRUCTION_SAMPLE } from "@handijitcom/engine-project-and-records/sqlite";
import { expect, it } from "vitest";

import { openSite } from "../support/construction";

/** What the company switches on its papers (ORTAK section 15), over the sample's payment. */
it("prints the company's note, keeps the signatures and leaves an approved payment as it was", () => {
  const site = openSite({ sector: { sample: CONSTRUCTION_SAMPLE } });
  site.call("sample.load");
  const payment = site
    .list("payment.payment")
    .rows.find(({ status }) => status === "calculated");
  if (payment === undefined) throw new Error("no payment waits");
  const paper = (output = "payment-report"): string =>
    site.call<{ html: string }>("outputs.render", {
      output,
      record: payment.id,
    }).html;
  const { choices, offered } = site.call<{
    choices: Record<string, unknown>;
    offered: string[];
  }>("core.document.choices");
  // A payment is signed and a measurement drawn whatever the company likes: neither is offered.
  expect(offered.toSorted()).toEqual(["logo", "note", "phone"]);
  const note = (text: string): void => {
    site.call("core.document.choices.save", { ...choices, note: text });
  };
  note("Bankamız: Örnek Bank");
  expect(paper()).toContain("Bankamız: Örnek Bank");
  expect(paper()).toContain("Düzenleyen");
  site.call("payment.approve", { id: payment.id, isDeductionsConfirmed: true });
  note("Yeni not");
  expect(paper()).toContain("Bankamız: Örnek Bank");
  expect(paper()).not.toContain("Yeni not");
});
