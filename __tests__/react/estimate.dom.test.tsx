import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, it } from "vitest";

import { four, openSite } from "../support/construction";
import { openProgram } from "../support/screen";

/** A file with a list of two items, and the program open on its estimate. */
const openEstimate = async (sheet: readonly (readonly string[])[] = []) => {
  const site = openSite();
  const list = site.priceList();
  site.item(list, "D.1", 100);
  site.item(list, "S.1", 40);
  const estimate = site.add("estimate.estimate", {
    name: "Okul binası",
    price_list: list.id,
  });
  await openProgram("Keşifler", { site, sheet });
  fireEvent.click(await screen.findByText("Okul binası"));
  await screen.findByRole("tab", { name: /Revizyonlar/ });
  return { site, estimate, list };
};
/** Types into the grid's cell the cursor is on and leaves it by a key. */
const type = async (label: string, value: string, key: string) => {
  const active = document.querySelector("[data-cell][data-active]");
  fireEvent.keyDown(active as Element, { key: "Enter" });
  const editor = await screen.findByRole("textbox", { name: label });
  fireEvent.change(editor, { target: { value } });
  fireEvent.keyDown(editor, { key });
};
const cell = (at: string): HTMLElement =>
  document.querySelector(`[data-cell="${at}"]`) as HTMLElement;

it("is written like a spreadsheet: group, item, quantity, the next row", async () => {
  const { site, estimate } = await openEstimate();
  fireEvent.click(await screen.findByRole("button", { name: "İlk pozu yaz" }));
  await screen.findByRole("grid", { name: "Keşif pozları" });
  // "duv" is enough for the group.
  await type("İş grubu", "duv", "Tab");
  await type("Poz no", "d.1", "Tab");
  await screen.findByText("D.1 işi");
  fireEvent.click(cell("0:4"));
  await type("Miktar", "12,5", "Enter");
  await waitFor(() => {
    expect(site.list("estimate.line").rows).toMatchObject([
      { group_name: "Duvar işleri", code: "D.1", qty: four(12.5) },
    ]);
  });
  // Enter opened the next row under it, with the group of the one above.
  await waitFor(() => {
    expect(cell("1:0").textContent).toContain("Duvar işleri");
  });
  // A wrong number stays in its cell and says why.
  fireEvent.click(cell("1:1"));
  await type("Poz no", "YOK", "Tab");
  await screen.findByText(/keşfin fiyat listesinde yok/);
  // Ctrl+D takes the cell above, which this group has already.
  fireEvent.click(cell("1:1"));
  fireEvent.keyDown(cell("1:1"), { key: "d", ctrlKey: true });
  await waitFor(() => {
    expect(cell("1:1").textContent).toContain("D.1");
  });
  await screen.findByText(/miktarını orada artırın/);
  expect(site.get("estimate.estimate", estimate.id)).toMatchObject({
    total: 125_000,
  });
});

it("measures a work with a formula and a deduction", async () => {
  const site = openSite();
  const list = site.priceList();
  site.item(list, "D.1", 100);
  const estimate = site.add("estimate.estimate", {
    name: "Okul binası",
    price_list: list.id,
  });
  const line = site.add("estimate.line", {
    estimate: estimate.id,
    group_name: "Duvar",
    code: "D.1",
  });
  await openProgram("Keşifler", { site });
  fireEvent.click(await screen.findByText("Okul binası"));
  fireEvent.click(await screen.findByRole("button", { name: "Metraj" }));
  await screen.findByRole("grid", { name: "Metraj" });
  await type("Açıklama", "Dış duvar", "Tab");
  for (const [at, label, value] of [
    ["0:4", "Adet", "2"],
    ["0:5", "Boy", "6,5"],
    ["0:7", "Yükseklik", "2,8"],
    ["0:8", "Formül", "ADET * EN"],
  ] as const) {
    fireEvent.click(cell(at));
    await type(label, value, "Tab");
  }
  await screen.findByText(/ölçülerden biri boş/);
  // A wrong row is not kept; the ones before it were.
  await screen.findByText(/Eksik satır tamamlanınca kaydedilir/);
  fireEvent.click(cell("0:8"));
  fireEvent.keyDown(cell("0:8"), { key: "Delete" });
  // The second row, copied from the first and taken off: 36,40 − 5,20.
  fireEvent.click(screen.getByRole("button", { name: "Ölçü satırı ekle" }));
  fireEvent.click(cell("1:4"));
  fireEvent.keyDown(cell("1:4"), { key: "d", ctrlKey: true });
  fireEvent.click(cell("1:5"));
  await type("Boy", "2,6", "Tab");
  fireEvent.click(within(cell("1:9")).getByRole("checkbox"));
  await screen.findByText("Toplam 31,2 m² · Değişiklikler hemen kaydedilir.");
  fireEvent.click(screen.getByRole("button", { name: "Keşfe dön" }));
  await screen.findByRole("button", { name: "Metraj (2)" });
  expect(site.get("estimate.line", line.id)).toMatchObject({
    qty: four(31.2),
    measure_count: 2,
  });
});

it("opens a revision with another list's prices and shows the difference", async () => {
  const { site, estimate, list } = await openEstimate();
  for (const code of ["D.1", "S.1"])
    site.add("estimate.line", {
      estimate: estimate.id,
      group_name: "Duvar",
      code,
      qty: four(1),
    });
  const next = site.priceList({ year: 2027 });
  site.item(next, "D.1", 130);
  fireEvent.click(screen.getByRole("button", { name: "Diğer işlemler" }));
  fireEvent.click(
    await screen.findByRole("menuitem", { name: "Yeniden fiyatla" })
  );
  const dialog = await screen.findByRole("dialog");
  const submit = within(dialog).getByRole("button", {
    name: "Yeniden fiyatla",
  });
  fireEvent.click(submit);
  await within(dialog).findByText("Fiyat listesini seçin.");
  fireEvent.click(within(dialog).getByLabelText(/Fiyat listesi/));
  fireEvent.click(
    await screen.findByRole("option", { name: "Deneme Kurumu 2027" })
  );
  fireEvent.click(submit);
  await screen.findByText(/1 poz yeni listede yok/);
  // 130 − 100
  await screen.findByText(/Toplam fark 30,00/);
  expect(list.id).not.toBe(next.id);
  expect(site.list("estimate.estimate").rows).toMatchObject([
    { revision: 2, status: "draft" },
    { revision: 1, status: "final" },
  ]);
});

it("takes its items out of a spreadsheet", async () => {
  const { site } = await openEstimate([
    ["İş grubu", "Poz No", "Miktarı"],
    ["Duvar işleri", "D.1", "12,5"],
    ["Boya", "S.1", "3"],
  ]);
  fireEvent.click(screen.getByRole("button", { name: "Diğer işlemler" }));
  fireEvent.click(
    await screen.findByRole("menuitem", { name: "Pozları dosyadan al" })
  );
  await screen.findByText(/keşfine yazılır/);
  fireEvent.click(await screen.findByRole("button", { name: "Dosya seç" }));
  await screen.findByText(/liste.xlsx · 2 satır/);
  fireEvent.click(screen.getByRole("button", { name: "İleri" }));
  await screen.findByText(/Benzer başlıklar/);
  fireEvent.click(screen.getByRole("button", { name: "İleri" }));
  fireEvent.click(await screen.findByRole("button", { name: /aktar/i }));
  await waitFor(() => {
    expect(site.list("estimate.line").rows).toMatchObject([
      { code: "D.1", amount: 125_000 },
      { code: "S.1", amount: 12_000 },
    ]);
  });
});
