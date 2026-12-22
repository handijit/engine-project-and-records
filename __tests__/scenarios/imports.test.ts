import { suggestMapping, wireRows } from "@handijitcom/data";
import { recordImportFields } from "@handijitcom/engine-kit";
import {
  ALL_RECORDS,
  ENGINE_TERMS,
  isImported,
} from "@handijitcom/engine-project-and-records";
import { describe, expect, it } from "vitest";

import { openSite } from "../support/construction";
import { IMPORT_FILES } from "../support/imports";
import type { ImportFile } from "../support/imports";

type Cells = readonly (string | number | Date)[];

/** The file as the import screen sends it: the columns found by their headers. */
const requestOf = (
  { channel, headers }: ImportFile,
  rows: readonly Cells[]
) => {
  const definition = ALL_RECORDS.find((each) => each.channel === channel);
  if (definition === undefined) throw new Error(channel);
  const fields = recordImportFields(definition, (label) =>
    typeof label === "string"
      ? label
      : (ENGINE_TERMS.words[label.term] ?? label.term)
  );
  return {
    fileName: "liste.xlsx",
    rows: wireRows(rows, { withTime: true }),
    mapping: suggestMapping(headers, fields),
  };
};
const [PRICES] = IMPORT_FILES as readonly [ImportFile];

it("has a file of every kind the import offers", () => {
  expect(IMPORT_FILES.map(({ channel }) => channel).sort()).toEqual(
    ALL_RECORDS.filter(isImported)
      .map(({ channel }) => channel)
      .sort()
  );
});

describe.each(IMPORT_FILES)("a file of $label", (file) => {
  const bring = (row: Cells): void => {
    const site = openSite();
    site.call("shell.day.start");
    const list = site.priceList({ kind: "official" });
    if (file.channel === "estimate.line") {
      site.item(list, "D.1", 100);
      site.add("estimate.estimate", { name: "Okul", price_list: list.id });
    }
    if (file.channel === "contract.line") site.contract();
    const request = requestOf(file, [row]);
    expect(
      site.answer(`${file.channel}:import-preview`, request)
    ).toMatchObject({ errorCount: 0 });
    const { batchId } = site.answer<{ batchId: number }>(
      `${file.channel}:import-commit`,
      request
    );
    expect(site.list(file.channel).rows).toEqual([
      expect.objectContaining(file.kept),
    ]);
    // The same file again: its row is known, and nothing is written twice.
    expect(
      site.answer(`${file.channel}:import-preview`, request)
    ).toMatchObject({ createCount: 0, errorCount: 1 });
    expect(site.answer(`${file.channel}:import-undo`, batchId)).toMatchObject({
      ok: true,
      skipped: [],
    });
    expect(site.list(file.channel).total).toBe(0);
  };
  it("is brought in and taken back as typed text (CSV)", () => {
    bring(file.row.map(({ text }) => text));
  });
  it("is brought in and taken back in Excel's dates and numbers", () => {
    bring(file.row.map(({ value }) => value));
  });
});

describe("a price list's file", () => {
  it("is not written while one of its rows is wrong", () => {
    const site = openSite();
    site.priceList();
    const row = (code: string, price: string): Cells => [
      "Deneme Kurumu 2026",
      code,
      "İş",
      "m",
      price,
    ];
    const request = requestOf(PRICES, [
      row("1", "10,50"),
      row("1", "11"),
      row("2", "on lira"),
    ]);
    expect(site.answer("pricebook.item:import-preview", request)).toMatchObject(
      { errorCount: 2 }
    );
    site.answer("pricebook.item:import-commit", request);
    expect(site.list("pricebook.item").total).toBe(0);
  });

  it("brings in a whole institution's list", { timeout: 120_000 }, () => {
    const site = openSite();
    site.priceList({ kind: "official" });
    const count = 5_000;
    const request = requestOf(
      PRICES,
      Array.from({ length: count }, (_, index) => [
        "Deneme Kurumu 2026",
        `15.${String(index).padStart(5, "0")}`,
        `İmalat ${String(index)}`,
        "m²",
        index + 0.25,
      ])
    );
    site.answer("pricebook.item:import-commit", request);
    expect(site.list("pricebook.item", { search: "15.04999" })).toMatchObject({
      total: 1,
      rows: [{ unit_price: 49_992_500 }],
    });
    expect(site.list("pricebook.price-list").rows).toMatchObject([
      { item_count: count },
    ]);
  });
});
