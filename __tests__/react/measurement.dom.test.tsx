import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, it } from "vitest";

import { four, openSite } from "../support/construction";
import type { Site } from "../support/construction";
import { click, more, openProgram, type } from "../support/screen";

/** A contract with one wall of 50 m². */
const withWall = (): { site: Site; contract: string; line: string } => {
  const site = openSite();
  const contract = site.contract().id;
  const line = site.add("contract.line", {
    contract,
    group_name: "Duvar işleri",
    code: "D.1",
    description: "Tuğla duvar",
    unit: "m²",
    contract_qty: four(50),
    unit_price: four(100),
  }).id;
  return { site, contract, line };
};
const rowsOf = (site: Site) => site.list("measurement.measurement").rows;

it("measures a work and approves it with the measures typed", async () => {
  const { site } = withWall();
  await openProgram("Ataşmanlar", { site });
  fireEvent.click(
    (await screen.findAllByRole("button", { name: "Ataşman gir" }))[0]!
  );
  const dialog = await screen.findByRole("dialog");
  // The only open contract stands chosen.
  await within(dialog).findByDisplayValue("Okul binası");
  await click("Devam et");
  await screen.findByText("Ölçülen kalemi seçin.");
  fireEvent.click(within(dialog).getByRole("combobox", { name: /Kalem/ }));
  fireEvent.click(await screen.findByRole("option", { name: /D\.1/ }));
  await screen.findByText(/Sözleşmede 50 m²/);
  await click("Devam et");
  await screen.findByRole("grid", { name: "Metraj" });
  await type("0:5", "Boy", "20");
  await type("0:7", "Yükseklik", "3");
  // 60 m² where the contract has 50.
  await screen.findByText("Sözleşmedeki miktar aşılıyor");
  await click("Onayla");
  await waitFor(() => {
    expect(rowsOf(site)).toMatchObject([{ qty: four(60), status: "approved" }]);
  });
  await screen.findByText(/^Onaylı ataşman değiştirilemez; yanlışsa/);
});

it("takes the quantity itself where there is no measure", async () => {
  const { site, contract, line } = withWall();
  site.add("measurement.measurement", {
    contract,
    line,
    measured_on: "2026-05-20",
  });
  await openProgram("Ataşmanlar", { site });
  fireEvent.click(await screen.findByRole("tab", { name: /Tümü/ }));
  fireEvent.click(await screen.findByText("ATŞ-000001"));
  await screen.findByRole("grid", { name: "Metraj" });
  await type("0:4", "Adet", "0");
  await screen.findByText(/Adet 0 olmaz/);
  fireEvent.keyDown(await screen.findByRole("textbox", { name: "Adet" }), {
    key: "Escape",
  });
  await type("0:10", "Miktar (m²)", "12,5");
  await screen.findByText(/Toplam 12,5 m² · Değişiklikler hemen/);
  await waitFor(() => {
    expect(rowsOf(site)).toMatchObject([{ qty: four(12.5) }]);
  });
});

it("gives a measurement back with its reason", async () => {
  const { site, contract, line } = withWall();
  const { id } = site.add("measurement.measurement", {
    contract,
    line,
    measured_on: "2026-05-20",
    qty: four(12),
  });
  site.call("measurement.submit", { id });
  await openProgram("Ataşmanlar", { site });
  fireEvent.click(await screen.findByRole("tab", { name: /Onay bekleyen/ }));
  fireEvent.click(await screen.findByText("ATŞ-000001"));
  await more("İade et");
  const dialog = await screen.findByRole("dialog");
  fireEvent.change(within(dialog).getByRole("textbox"), {
    target: { value: "Kapı düşülmemiş." },
  });
  fireEvent.click(within(dialog).getByRole("button", { name: "İade et" }));
  await screen.findByText("Kapı düşülmemiş.");
  expect(rowsOf(site)).toMatchObject([{ status: "returned" }]);
  await more("Yeniden kontrole gönder");
  await waitFor(() => {
    expect(rowsOf(site)).toMatchObject([{ status: "in_review" }]);
  });
});

it("approves what waits in a contract and shows it in the green ledger", async () => {
  const { site, contract, line } = withWall();
  for (const qty of [four(12), four(8)]) {
    site.add("measurement.measurement", {
      contract,
      line,
      measured_on: "2026-05-20",
      qty,
    });
  }
  // One with nothing written yet waits too, but has nothing to approve.
  site.add("measurement.measurement", {
    contract,
    line,
    measured_on: "2026-05-21",
  });
  await openProgram("Sözleşmeler", { site });
  fireEvent.click(await screen.findByText("Okul binası"));
  fireEvent.click(await screen.findByRole("tab", { name: "Ataşmanlar" }));
  await click("Bekleyenleri onayla (2)");
  await click("Onayla");
  await waitFor(() => {
    expect(rowsOf(site).map(({ status }) => status)).toEqual([
      "entered",
      "approved",
      "approved",
    ]);
  });
  fireEvent.click(await screen.findByRole("tab", { name: "Yeşil defter" }));
  const table = await screen.findByRole("table", { name: "Yeşil defter" });
  fireEvent.click(await within(table).findByText("Tuğla duvar"));
  const entries = await screen.findByRole("table", {
    name: "Kalemin ataşmanları",
  });
  expect(within(entries).getAllByText("Bu dönem")).toHaveLength(2);
  await screen.findByText(/toplam 20 m²/);
  // One of them is opened: the ledger, kept in its tab, is not come back to with the window over it.
  fireEvent.click(
    within(entries).getAllByRole("row")[1]?.querySelector("td") as HTMLElement
  );
  await screen.findByRole("heading", { name: /Tuğla duvar|^AT/ });
  fireEvent.click(
    within(screen.getByRole("navigation", { name: "Açık sekmeler" })).getByRole(
      "button",
      { name: "Okul binası" }
    )
  );
  await screen.findByRole("table", { name: "Yeşil defter" });
  expect(
    screen.queryByRole("table", { name: "Kalemin ataşmanları" })
  ).toBeNull();
});

it("asks a lump sum's percent, not its measures", async () => {
  const site = openSite();
  const contract = site.contract({ kind: "lump_sum" });
  site.add("contract.line", {
    contract: contract.id,
    group_name: "Elektrik",
    code: "1",
    description: "Kablo çekilmesi",
    weight: 1_000_000,
  });
  await openProgram("Ataşmanlar", { site });
  fireEvent.click(
    (await screen.findAllByRole("button", { name: "Ataşman gir" }))[0]!
  );
  fireEvent.click(await screen.findByRole("combobox", { name: /Kalem/ }));
  fireEvent.click(await screen.findByRole("option", { name: /Kablo/ }));
  fireEvent.change(await screen.findByLabelText(/Bugüne kadar gerçekleşen/), {
    target: { value: "62,5" },
  });
  await click("Devam et");
  await screen.findByRole("button", { name: "Onayla" });
  expect(rowsOf(site)).toMatchObject([{ qty: four(62.5) }]);
  expect(screen.queryByRole("grid", { name: "Metraj" })).toBeNull();
});

it("keeps no sketch without its file", async () => {
  const { site, contract, line } = withWall();
  site.add("measurement.measurement", {
    contract,
    line,
    measured_on: "2026-05-20",
    qty: four(12),
  });
  await openProgram("Ataşmanlar", { site });
  fireEvent.click(await screen.findByText(/Tuğla duvar/));
  fireEvent.click(
    await screen.findByRole("tab", { name: "Kroki ve fotoğraflar" })
  );
  await screen.findByRole("button", { name: "Dosya ekle" });
  expect(screen.queryByRole("button", { name: "Dosyasız ekle" })).toBeNull();
});
