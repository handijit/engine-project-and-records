import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, it } from "vitest";

import { four } from "../support/construction";
import { openProgram } from "../support/screen";

const openItems = (sheet: readonly (readonly string[])[] = []) =>
  openProgram("Poz ve fiyatlar", { sheet });
const tab = (name: RegExp): void => {
  fireEvent.click(screen.getByRole("tab", { name }));
};

it("lists the items of every list and removes one, to be taken back", async () => {
  const site = await openItems();
  site.item(site.priceList(), "15.7", 12.5);
  tab(/Birimler/);
  await screen.findByRole("button", { name: "Yeni birim" });
  tab(/Pozlar/);
  const row = (await screen.findByText("15.7")).closest("tr") as HTMLElement;
  expect(within(row).getByText("12,50 TL")).toBeTruthy();
  expect(within(row).getByText("Deneme Kurumu 2026")).toBeTruthy();
  fireEvent.click(within(row).getByRole("button", { name: "Sil" }));
  const dialog = await screen.findByRole("dialog");
  fireEvent.click(within(dialog).getByRole("button", { name: "Sil" }));
  await waitFor(() => {
    expect(site.list("pricebook.item").total).toBe(0);
  });
  fireEvent.click(await screen.findByRole("button", { name: "Geri al" }));
  await waitFor(() => {
    expect(site.list("pricebook.item").total).toBe(1);
  });
});

it("asks for a new unit price with its analysis, the unit out of its list", async () => {
  const site = await openItems();
  tab(/Yeni birim fiyatlar/);
  const add = await screen.findAllByRole("button", {
    name: "Yeni birim fiyat",
  });
  fireEvent.click(add[0] as HTMLElement);
  const dialog = await screen.findByRole("dialog");
  expect(within(dialog).getByText("Analiz")).toBeTruthy();
  const write = (label: RegExp, value: string): void => {
    fireEvent.change(within(dialog).getByLabelText(label), {
      target: { value },
    });
  };
  write(/Poz no/, "YBF-1");
  write(/Tanım/, "Panel kaplanması");
  write(/Birim fiyat/, "1.840,50");
  fireEvent.click(within(dialog).getByLabelText(/^Birim(?! fiyat)/));
  fireEvent.click(await screen.findByRole("option", { name: "m²" }));
  fireEvent.click(within(dialog).getByRole("button", { name: "Kaydet" }));
  await waitFor(() => {
    expect(site.list("pricebook.new-price").rows).toMatchObject([
      { code: "YBF-1", unit: "m²", unit_price: four(1_840.5) },
    ]);
  });
});

it("brings an institution's file into the list it was opened for", async () => {
  const site = await openItems([
    ["Poz No", "Tanımı", "Ölçü Birimi", "Birim Fiyatı"],
    ["15.1", "Kazı yapılması", "m3", "92,40"],
    ["15.2", "Dolgu yapılması", "m3", "486,90"],
  ]);
  const list = site.priceList({ kind: "official" });
  tab(/Fiyat listeleri/);
  fireEvent.click(
    await screen.findByRole("button", { name: "Listeyi içe al" })
  );
  await screen.findByText(/listesine yazılır/);
  fireEvent.click(await screen.findByRole("button", { name: "Dosya seç" }));
  await screen.findByText(/liste.xlsx · 2 satır/);
  fireEvent.click(screen.getByRole("button", { name: "İleri" }));
  await screen.findByText(/Benzer başlıklar/);
  // The list is the page's: the file is not asked for it.
  expect(screen.queryByText(/Fiyat listesi sütunu/)).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "İleri" }));
  fireEvent.click(await screen.findByRole("button", { name: "İçe aktar" }));
  await waitFor(() => {
    expect(
      site.list("pricebook.item", { filters: { "price-list": [list.id] } }).rows
    ).toMatchObject([
      { code: "15.1", unit: "m³", unit_price: four(92.4) },
      { code: "15.2", unit_price: four(486.9) },
    ]);
  });
});
