// Every table says how its cells are edited or why they are not (TASARIM section 6), and what is
// typed in a cell is written as the record's form writes it.
import { undeclaredCells } from "@handijitcom/qa";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, it } from "vitest";

import { CONSTRUCTION_SAMPLE } from "../../lib/sqlite/sample";
import { four, openSite } from "../support/construction";
import { click, fill, openProgram } from "../support/screen";

const MENU = [
  "Bugün",
  "Sözleşmeler",
  "Ataşmanlar",
  "Hakedişler",
  "Keşifler",
  "Poz ve fiyatlar",
];
const tabs = (): HTMLElement[] => screen.queryAllByRole("tab");
const settle = (): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, 60));

it("leaves no column of any table unexplained", async () => {
  const site = openSite({ sector: { sample: CONSTRUCTION_SAMPLE } });
  site.call("sample.load");
  await openProgram("Bugün", { site });
  const found = new Set<string>();
  const read = async (): Promise<void> => {
    await settle();
    for (const one of undeclaredCells()) found.add(one);
  };
  const readTabs = async (): Promise<void> => {
    await read();
    for (let at = 0; at < tabs().length; at += 1) {
      fireEvent.click(tabs()[at] as HTMLElement);
      await read();
    }
  };
  const read_pages: string[] = [];
  for (const item of MENU) {
    fireEvent.click(screen.getByRole("link", { name: item }));
    await readTabs();
    const all = tabs().find(({ textContent }) => /^Tümü/u.test(textContent));
    if (all === undefined) continue;
    fireEvent.click(all);
    await settle();
    const [, row] = screen.getAllByRole("row");
    fireEvent.click(row as HTMLElement);
    await settle();
    read_pages.push(item);
    await readTabs();
  }
  expect(read_pages).toEqual([
    "Sözleşmeler",
    "Ataşmanlar",
    "Hakedişler",
    "Keşifler",
  ]);
  expect([...found]).toEqual([]);
}, 120_000);

it("edits a private list's item in its cells and no institution's", async () => {
  const site = openSite();
  site.item(site.priceList(), "15.7", 12.5);
  const official = site.priceList({ kind: "official", year: 2025 });
  site.item(official, "15.8", 40);
  await openProgram("Poz ve fiyatlar", { site });
  await fill(/^Birim fiyat.*12,5/, "Birim fiyat", "13,75");
  await waitFor(() => {
    expect(site.list("pricebook.item", { search: "15.7" }).rows).toMatchObject([
      { code: "15.7", unit_price: four(13.75) },
    ]);
  });
  const row = (await screen.findByText("15.8")).closest("tr") as HTMLElement;
  expect(
    within(row).queryByRole("button", { name: /^Birim fiyat/ })
  ).toBeNull();
  // The item's number opens it.
  await click("15.7");
  await screen.findByRole("dialog");
});

it("keeps the price an analysis makes, and takes the unit out of its list", async () => {
  const site = openSite();
  site.call("shell.day.start");
  const rate = site.item(site.priceList(), "D.1", 100);
  site.add("pricebook.new-price", {
    code: "YBF-1",
    unit: "m²",
    description: "Panel",
    lines: [{ item: rate.id, qty: four(2) }],
  });
  await openProgram("Poz ve fiyatlar", { site });
  fireEvent.click(screen.getByRole("tab", { name: /Yeni birim fiyatlar/ }));
  const price = site.list("pricebook.new-price").rows[0]?.["unit_price"];
  await fill(/^Birim fiyat/, "Birim fiyat", "1");
  await screen.findByText("Bu fiyat analizden geliyor; analizi değiştirin.");
  fireEvent.keyDown(screen.getByRole("textbox", { name: "Birim fiyat" }), {
    key: "Escape",
  });
  await click(/^Birim(?! fiyat)/);
  fireEvent.click(await screen.findByRole("option", { name: "adet" }));
  await waitFor(() => {
    expect(site.list("pricebook.new-price").rows).toMatchObject([
      { unit: "adet", unit_price: price },
    ]);
  });
});

it("moves no item of its own into an institution's list", () => {
  const site = openSite();
  const row = site.item(site.priceList(), "15.7", 12.5);
  const official = site.priceList({ kind: "official", year: 2025 });
  expect(
    site.unchanged("pricebook.item", row, { price_list: official.id })
  ).toBe("INVALID");
});

it("edits a deduction's rate in its cell; the advance's is the contract's", async () => {
  const site = openSite();
  site.call("shell.day.start");
  const contract = site.contract({
    advance_amount: 100_000,
    advance_recovery_rate: 1_000,
  });
  site.call("contract.applyDeductionTemplate", {
    contract: contract.id,
    template: "public_2025",
  });
  const of = () =>
    site.list("contract.deduction", { filters: { contract: [contract.id] } })
      .rows;
  const other = of().find(({ kind }) => kind !== "advance_offset") as Record<
    string,
    unknown
  >;
  await openProgram("Sözleşmeler", { site });
  fireEvent.click(await screen.findByText("Okul binası"));
  const table = await screen.findByRole("table", { name: "Kesintiler" });
  const rowOf = async (label: string): Promise<HTMLElement> =>
    (await within(table).findByText(label)).closest("tr") as HTMLElement;
  fireEvent.click(
    within(await rowOf(other["label"] as string)).getByRole("button", {
      name: /^Oran/,
    })
  );
  const field = await screen.findByRole("textbox", { name: "Oran" });
  fireEvent.change(field, { target: { value: "7" } });
  fireEvent.keyDown(field, { key: "Enter" });
  await waitFor(() => {
    expect(of().find(({ id }) => id === other["id"])).toMatchObject({
      rate: four(7),
    });
  });
  const advance = of().find(({ kind }) => kind === "advance_offset") as Record<
    string,
    unknown
  >;
  expect(
    within(await rowOf(advance["label"] as string)).queryByRole("button", {
      name: /^Oran/,
    })
  ).toBeNull();
});
