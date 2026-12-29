// The screens a greyed button opens, reached another way: the licence is taken back while one of
// them is open, or the program starts read-only. None of them writes (main refuses it as well:
// host/tests/shell.e2e.ts).
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, it } from "vitest";

import { four, openSite } from "../support/construction";
import type { Site } from "../support/construction";
import { click, openProgram, revokeLicence } from "../support/screen";

const field = (name: RegExp) => screen.findByLabelText(name);
const next = () => click("İleri");
const write = async (name: RegExp, value: string): Promise<void> => {
  const input = await field(name);
  fireEvent.change(input, { target: { value } });
  fireEvent.blur(input);
};
const item = async (name: string): Promise<void> => {
  await click("Diğer işlemler");
  fireEvent.click(await screen.findByRole("menuitem", { name }));
};
/** Nothing writes: neither the greyed button nor the keys that press it. */
const refuses = async (name: string | RegExp): Promise<void> => {
  const button = await screen.findByRole<HTMLButtonElement>("button", { name });
  await waitFor(() => {
    expect(button.isConnected && !button.disabled).toBe(false);
  });
  const shown = screen.getByRole<HTMLButtonElement>("button", { name });
  expect(shown.disabled).toBe(true);
  fireEvent.click(shown);
  fireEvent.keyDown(shown, { key: "Enter", ctrlKey: true });
  await new Promise((resolve) => setTimeout(resolve, 50));
};
const estimated = (): Site => {
  const site = openSite();
  const list = site.priceList();
  site.item(list, "D.1", 100);
  site.add("estimate.estimate", { name: "Okul binası", price_list: list.id });
  return site;
};

it("fills a new contract and opens none", async () => {
  const site = estimated();
  site.contract({ name: "Eski iş" });
  await openProgram("Sözleşmeler", { site });
  fireEvent.click(await screen.findByText("Eski iş"));
  fireEvent.click(await screen.findByRole("tab", { name: /^Taşeronlar/ }));
  await click("Taşeron sözleşmesi aç");
  await screen.findByRole("heading", {
    level: 1,
    name: "Yeni taşeron sözleşmesi",
  });
  await write(/^İşin adı/, "Elektrik işi");
  // The licence goes after the firm is written: the rest of the form is only read.
  await click("Yeni firma");
  const dialog = await screen.findByRole("dialog");
  fireEvent.change(within(dialog).getByTestId("field-name"), {
    target: { value: "Örnek Elektrik" },
  });
  fireEvent.click(within(dialog).getByRole("button", { name: /Kaydet|Ekle/ }));
  await waitFor(() => {
    expect(screen.queryByRole("dialog")).toBeNull();
  });
  revokeLicence();
  await write(/Sözleşme bedeli/, "1.000");
  await refuses("Sözleşmeyi aç");
  expect(site.list("contract.contract").total).toBe(1);
});

it("fills the payments before the program and keeps none", async () => {
  const site = openSite();
  const contract = site.contract();
  site.add("contract.line", {
    contract: contract.id,
    group_name: "Duvar",
    description: "Tuğla duvar",
    unit: "m²",
    code: "D.1",
    contract_qty: four(100),
    unit_price: four(100),
  });
  await openProgram("Sözleşmeler", { site });
  fireEvent.click(await screen.findByText("Okul binası"));
  fireEvent.click(await screen.findByRole("tab", { name: "Hakedişler" }));
  await click("Önceki hakedişleri gir");
  await write(/Son hakedişin numarası/, "4");
  await write(/Dönem sonu/, "2026-11-30");
  await write(/Yapılan işin toplamı/, "0,00");
  revokeLicence();
  await refuses("Kaydet");
  expect(site.call("contract.opening", { contract: contract.id })).toBeNull();
});

it("reads an estimate's file and writes none of its items", async () => {
  const site = estimated();
  await openProgram("Keşifler", {
    site,
    sheet: [
      ["İş grubu", "Poz No", "Miktarı"],
      ["Duvar işleri", "D.1", "12,5"],
    ],
  });
  fireEvent.click(await screen.findByText("Okul binası"));
  await item("Pozları dosyadan al");
  await click("Dosya seç");
  await screen.findByText(/liste.xlsx · 1 satır/);
  await next();
  await screen.findByText(/Benzer başlıklar/);
  await next();
  await screen.findByRole("button", { name: "İçe aktar" });
  revokeLicence();
  await refuses("İçe aktar");
  expect(site.list("estimate.line").total).toBe(0);
});

it("does not offer an empty program's first steps, which open a new contract", async () => {
  await openProgram("Bugün");
  await screen.findByText("İlk sözleşmenizi açın");
  revokeLicence();
  await waitFor(() => {
    expect(screen.queryByText("İlk sözleşmenizi açın")).toBeNull();
  });
  expect(
    screen
      .getAllByRole<HTMLButtonElement>("button", { name: "Yeni sözleşme" })
      .every(({ disabled }) => disabled)
  ).toBe(true);
});
