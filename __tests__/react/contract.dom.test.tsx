import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, it } from "vitest";

import { four, openSite } from "../support/construction";
import type { Row, Site, Values } from "../support/construction";
import { cell, click, openProgram, type } from "../support/screen";

const field = (name: string | RegExp): Promise<HTMLElement> =>
  screen.findByLabelText(name);
const write = async (name: string | RegExp, value: string): Promise<void> => {
  const input = await field(name);
  fireEvent.change(input, { target: { value } });
  fireEvent.blur(input);
};
/** The program open on a contract's tab. */
const openContract = async (
  tab: string,
  {
    more = {},
    lines = [],
    sheet = [],
    sheetError = null,
  }: {
    readonly more?: Values;
    readonly lines?: readonly Values[];
    readonly sheet?: readonly (readonly string[])[];
    readonly sheetError?: string | null;
  } = {}
): Promise<{ site: Site; contract: Row }> => {
  const site = openSite();
  const contract = site.contract(more);
  for (const line of lines)
    site.add("contract.line", {
      contract: contract.id,
      group_name: "Duvar işleri",
      description: "Tuğla duvar",
      unit: "m²",
      ...line,
    });
  await openProgram("Sözleşmeler", { site, sheet, sheetError });
  fireEvent.click(await screen.findByText("Okul binası"));
  fireEvent.click(await screen.findByRole("tab", { name: tab }));
  return { site, contract };
};

it("opens a contract on one screen out of an estimate", async () => {
  const site = openSite();
  const list = site.priceList();
  site.item(list, "D.1", 100);
  const estimate = site.add("estimate.estimate", {
    name: "Okul binası",
    price_list: list.id,
  });
  site.add("estimate.line", {
    estimate: estimate.id,
    group_name: "Duvar",
    code: "D.1",
    qty: four(50),
  });
  await openProgram("Keşifler", { site });
  fireEvent.click(await screen.findByText("Okul binası"));
  await click("Diğer işlemler");
  fireEvent.click(
    await screen.findByRole("menuitem", { name: "Sözleşmeye aktar" })
  );
  await screen.findByRole("heading", { level: 1, name: "Yeni sözleşme" });
  // Its other terms are closed under the needed ones.
  const more = screen
    .getByText("Diğer koşullar")
    .closest("details") as HTMLDetailsElement;
  expect(more.open).toBe(false);
  await click("Sözleşmeyi aç");
  await screen.findAllByText("İdareyi ya da işvereni seçin.");
  await click("Yeni firma");
  const dialog = await screen.findByRole("dialog");
  fireEvent.change(within(dialog).getByTestId("field-name"), {
    target: { value: "Örnek İdare" },
  });
  fireEvent.click(within(dialog).getByRole("button", { name: /Kaydet|Ekle/ }));
  await waitFor(() => {
    expect(site.list("party.account").rows).toMatchObject([
      { name: "Örnek İdare", kind: "administration" },
    ]);
  });
  await field(/Kalemler nereden/);
  await screen.findByText(/Keşfin toplamı 5\.000,00/);
  // A gap in a closed term opens the section it stands in.
  await field(/Kesintileri şablondan al: Özel iş/);
  await write(/Verilen avans/, "100");
  await click("Sözleşmeyi aç");
  await screen.findAllByText("Sözleşmedeki avans mahsup oranını yazın.");
  expect(more.open).toBe(true);
  await write(/Avans mahsup oranı/, "10");
  await click("Sözleşmeyi aç");
  await screen.findByRole("heading", { name: "Okul binası" });
  expect(site.list("contract.contract").rows).toMatchObject([
    { amount: 500_000, line_count: 1, line_total: 500_000 },
  ]);
  expect(site.get("estimate.estimate", estimate.id)).toMatchObject({
    status: "transferred",
  });
  // It opens on its lines, what a contract is written for.
  await screen.findByRole("grid", { name: "Sözleşme kalemleri" });
  fireEvent.click(await screen.findByRole("tab", { name: "Özet" }));
  // The template's rates are proposals until the first payment's approval.
  expect((await screen.findAllByText("Öneri")).length).toBeGreaterThan(1);
});

it("writes a contract's lines and says what does not add up", async () => {
  const { site } = await openContract("Kalemler");
  await click("İlk kalemi yaz");
  await screen.findByRole("grid", { name: "Sözleşme kalemleri" });
  await type("0:0", "İş grubu", "duv");
  await type("0:1", "Poz no", "D.1");
  await type("0:2", "Tanım", "Tuğla duvar");
  await type("0:3", "Birim", "m²");
  await waitFor(() => {
    expect(site.list("contract.line").total).toBe(1);
  });
  await type("0:4", "Miktar", "100");
  await type("0:5", "Fiyat (TL)", "812,40");
  await waitFor(() => {
    expect(site.list("contract.line").rows).toMatchObject([
      { group_name: "Duvar işleri", code: "D.1", amount: 8_124_000 },
    ]);
  });
  await screen.findByText("Kalemlerin toplamı sözleşme bedelinden farklı");
});

it("says what a row still lacks, and does not leave it behind unasked", async () => {
  const { site } = await openContract("Kalemler");
  await click("İlk kalemi yaz");
  await screen.findByRole("grid", { name: "Sözleşme kalemleri" });
  await type("0:4", "Miktar", "10");
  await screen.findByText(
    /daha kaydedilmedi; tanımını ve birimini yazınca kaydedilir/
  );
  // Another row waits for this one: its empty cells say so.
  await click("Satır ekle");
  expect(cell("1:0")).toBeNull();
  expect(cell("0:2").getAttribute("aria-invalid")).toBe("true");
  fireEvent.click(await screen.findByRole("tab", { name: "Özet" }));
  const asked = await screen.findByRole("dialog");
  expect(site.list("contract.line").total).toBe(0);
  fireEvent.click(within(asked).getByRole("button", { name: "Ekranda kal" }));
  await type("0:2", "Tanım", "Tuğla duvar");
  await type("0:3", "Birim", "m²");
  await screen.findByText(/Değişiklikler hemen kaydedilir/);
  expect(site.list("contract.line").rows).toMatchObject([
    { group_name: "Genel", code: "1", contract_qty: four(10) },
  ]);
});

it("fills the schedule by the contract's months and keeps it", async () => {
  const { site, contract } = await openContract("İş programı", {
    more: { end_on: "2026-04-30" },
  });
  await click("Ayları sözleşme süresinden getir");
  await waitFor(() => {
    expect(cell("1:0").textContent).toBe("04.2026");
  });
  await type("0:1", "Planlanan iş (KDV hariç)", "4.000.000");
  await type("1:1", "Planlanan iş (KDV hariç)", "6.000.000");
  await screen.findByText("İş programı sözleşme bedelini tutuyor.");
  await click("İş programını kaydet");
  await waitFor(() => {
    expect(
      site.call<{ schedule: object[] }>("contract.terms", {
        contract: contract.id,
      }).schedule
    ).toEqual([
      { month: "2026-03", planned_amount: 400_000_000 },
      { month: "2026-04", planned_amount: 600_000_000 },
    ]);
  });
});

it("takes the payments before the program with their file", async () => {
  const { site, contract } = await openContract("Hakedişler", {
    lines: [
      { code: "D.1", contract_qty: four(100), unit_price: four(100) },
      { code: "D.2", contract_qty: four(10), unit_price: four(50) },
    ],
    sheet: [
      ["Poz no", "Kümülatif miktar"],
      ["d.1", "40"],
      ["YOK", "3"],
    ],
  });
  await click("Önceki hakedişleri gir");
  await screen.findByRole("grid", { name: "Kalemlerin kümülatifi" });
  await write(/Son hakedişin numarası/, "4");
  await write(/Dönem sonu/, "2026-11-30");
  await write(/Yapılan işin toplamı/, "4.250,00");
  await click("Dosyadan al");
  await screen.findByText(/Eşleşmeyen 1 satır alınmadı: YOK/);
  await screen.findByText(/250,00.*eksik/);
  await type("1:5", "Kümülatif miktar", "5");
  await screen.findByText("Kalemlerin toplamı hakedişin iş tutarını tutuyor.");
  await click("Kaydet");
  await screen.findByText("4. hakediş");
  expect(site.get("contract.contract", contract.id)).toMatchObject({
    done_amount: 425_000,
    last_payment: 4,
  });
});

const UNREAD = "Bu dosya bir Excel ya da CSV dosyası değil.";
const REFUSED = [
  ["cannot be read", { sheetError: UNREAD }, UNREAD],
  [
    "is empty",
    { sheet: [] },
    "Bu dosyada satır yok. Başlıkları ve satırları olan bir dosya seçin.",
  ],
] as const;

it.each([
  ...REFUSED,
  [
    "lacks a column",
    { sheet: [["Ay"], ["03.2026"]] },
    "Dosyada şu sütun bulunamadı: Planlanan tutar.",
  ],
] as const)(
  "says why the schedule's file is not taken when it %s",
  async (_name, file, reason) => {
    await openContract("İş programı", file);
    await click("Dosyadan al");
    await screen.findByText(reason);
  }
);

it.each([
  ...REFUSED,
  [
    "lacks a column",
    { sheet: [["Poz no"], ["D.1"]] },
    "Dosyada şu sütun bulunamadı: Kümülatif.",
  ],
] as const)(
  "says why the file of the payments before is not taken when it %s",
  async (_name, file, reason) => {
    await openContract("Hakedişler", {
      lines: [{ code: "D.1", contract_qty: four(100), unit_price: four(100) }],
      ...file,
    });
    await click("Önceki hakedişleri gir");
    await screen.findByRole("grid", { name: "Kalemlerin kümülatifi" });
    await click("Dosyadan al");
    await screen.findByText(reason);
  }
);
