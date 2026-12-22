import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, it } from "vitest";

import { four, openSite } from "../support/construction";
import type { Row, Site, Values } from "../support/construction";
import { openProgram } from "../support/screen";

const button = (name: string | RegExp): Promise<HTMLElement> =>
  screen.findByRole("button", { name });
const click = async (name: string | RegExp): Promise<void> => {
  fireEvent.click(await button(name));
};
const field = (name: string | RegExp): Promise<HTMLElement> =>
  screen.findByLabelText(name);
const write = async (name: string | RegExp, value: string): Promise<void> => {
  const input = await field(name);
  fireEvent.change(input, { target: { value } });
  fireEvent.blur(input);
};
const cell = (at: string): HTMLElement =>
  document.querySelector(`[data-cell="${at}"]`) as HTMLElement;
/** Types into the cell at a place and leaves it by a key. */
const type = async (at: string, label: string, value: string) => {
  fireEvent.click(cell(at));
  fireEvent.keyDown(cell(at), { key: "Enter" });
  const editor = await screen.findByRole("textbox", { name: label });
  fireEvent.change(editor, { target: { value } });
  fireEvent.keyDown(editor, { key: "Tab" });
};

/** The program open on a contract's tab. */
const openContract = async (
  tab: string,
  {
    more = {},
    lines = [],
    sheet = [],
  }: {
    readonly more?: Values;
    readonly lines?: readonly Values[];
    readonly sheet?: readonly (readonly string[])[];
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
  await openProgram("Sözleşmeler", { site, sheet });
  fireEvent.click(await screen.findByText("Okul binası"));
  fireEvent.click(await screen.findByRole("tab", { name: tab }));
  return { site, contract };
};

it("opens a contract step by step out of an estimate", async () => {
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
  await screen.findByRole("heading", { name: "Yeni sözleşme" });
  // The administration is asked for before the next step.
  await click(/Devam|İleri|Sonraki/);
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
  for (const next of ["İmza tarihi", "Sözleşme bedeli", "Kalemler nereden"]) {
    await click(/Devam|İleri|Sonraki/);
    await field(new RegExp(next));
  }
  await screen.findByText(/Keşfin toplamı 5\.000,00/);
  await click(/Devam|İleri|Sonraki/);
  await field(/Kesintileri şablondan al: Özel iş/);
  await click(/Devam|İleri|Sonraki/);
  const summary = await screen.findByTestId("contract-new-summary");
  await waitFor(() => {
    expect(summary.textContent).toContain("Örnek İdare");
  });
  await click("Sözleşmeyi aç");
  await screen.findByRole("heading", { name: "Okul binası" });
  expect(site.list("contract.contract").rows).toMatchObject([
    { amount: 500_000, line_count: 1, line_total: 500_000 },
  ]);
  expect(site.get("estimate.estimate", estimate.id)).toMatchObject({
    status: "transferred",
  });
  await click("Oranları onayla");
  await waitFor(() => {
    expect(
      site
        .list("contract.deduction")
        .rows.every(({ is_confirmed }) => is_confirmed)
    ).toBe(true);
  });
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
  await screen.findByText("4 no.lu");
  expect(site.get("contract.contract", contract.id)).toMatchObject({
    done_amount: 425_000,
    last_payment: 4,
  });
});
