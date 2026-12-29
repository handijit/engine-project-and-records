import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";

import { four, openSite } from "../support/construction";
import { click, openProgram, pane } from "../support/screen";

// Two hundred rows are drawn three times, in two seconds; a computer that is ten times as busy
// needs more than the usual half minute.
vi.setConfig({ testTimeout: 60_000 });

/** Two full pages of a list, and some more. */
const MANY = 205;
/** Asks for the next page until there is none. */
const readToTheEnd = async (): Promise<void> => {
  await click("Daha fazla göster");
  await screen.findByText(/ kayıttan ilk 200 tanesi/);
  await click("Daha fazla göster");
};

it("reads a contract's measurements to the last and approves every one that waits", async () => {
  const site = openSite();
  const contract = site.contract().id;
  const line = site.add("contract.line", {
    contract,
    group_name: "Duvar işleri",
    code: "D.1",
    description: "Tuğla duvar",
    unit: "m²",
    contract_qty: four(MANY),
    unit_price: four(100),
  }).id;
  for (let index = 0; index < MANY; index += 1) {
    const { id } = site.add("measurement.measurement", {
      contract,
      line,
      measured_on: "2026-05-20",
      qty: four(1),
    });
    site.call("measurement.submit", { id });
  }
  await openProgram("Ataşmanlar", { site });
  fireEvent.click(await screen.findByRole("tab", { name: /Onay bekleyen/ }));
  await screen.findByText(/205 kayıttan ilk 100 tanesi/);
  expect(screen.queryByText("ATŞ-000001")).toBeNull();
  await readToTheEnd();
  await screen.findByText("ATŞ-000001");
  expect(
    screen.queryByRole("button", { name: "Daha fazla göster" })
  ).toBeNull();

  fireEvent.click(screen.getByRole("link", { name: "Sözleşmeler" }));
  await screen.findByRole("heading", { name: "Sözleşmeler" });
  fireEvent.click(await within(pane()).findByText("Okul binası"));
  fireEvent.click(await screen.findByRole("tab", { name: "Ataşmanlar" }));
  await readToTheEnd();
  await screen.findByText("ATŞ-000001");
  await click("Bekleyenleri onayla (205)");
  await click("Onayla");
  await waitFor(() => {
    expect(
      site.list("measurement.measurement", {
        filters: { status: ["approved"] },
        limit: 1,
      }).total
    ).toBe(MANY);
  });
});

it.each([
  ["measurement", "Ataşmanlar", "Ataşman gir"],
  ["payment", "Hakedişler", "Yeni hakediş"],
])(
  "offers every open contract to a %s, the newest too",
  async (_, menu, add) => {
    const site = openSite();
    const employer = site.firm("İdare").id;
    for (let index = 1; index <= MANY; index += 1)
      site.contract({ name: `İş ${String(index)}`, employer });
    await openProgram(menu, { site });
    fireEvent.click((await screen.findAllByRole("button", { name: add }))[0]!);
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(
      await within(dialog).findByRole("combobox", { name: /Sözleşme/ })
    );
    await screen.findByRole("option", { name: /İş 205/ });
  }
);

it("opens a contract out of the oldest of many drafts", async () => {
  const site = openSite();
  for (let index = 1; index <= MANY; index += 1)
    site.add("estimate.estimate", { name: `Keşif ${String(index)}` });
  await openProgram("Keşifler", { site });
  await readToTheEnd();
  fireEvent.click(await screen.findByText("Keşif 1"));
  await click("Diğer işlemler");
  fireEvent.click(
    await screen.findByRole("menuitem", { name: "Sözleşmeye aktar" })
  );
  // The draft it came from is known, though 204 are newer.
  await screen.findByDisplayValue("Keşif 1");
});

it("reads the firms to the last one", async () => {
  const site = openSite();
  for (let index = 1; index <= MANY; index += 1)
    site.firm(`Firma ${String(index).padStart(3, "0")}`);
  await openProgram("Sözleşmeler", { site });
  fireEvent.click(await screen.findByRole("tab", { name: /Firmalar/ }));
  await screen.findByText("Firma 001");
  expect(screen.queryByText("Firma 205")).toBeNull();
  await readToTheEnd();
  await screen.findByText("Firma 205");
});
