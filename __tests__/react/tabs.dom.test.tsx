// Every screen stays open in its tab, over a bar whose figures are the lists they open.
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, it } from "vitest";

import { four, openSite } from "../support/construction";
import { click, more, openProgram, pane } from "../support/screen";

const strip = (): HTMLElement =>
  screen.getByRole("navigation", { name: "Açık sekmeler" });
const openTab = (name: string | RegExp): void => {
  fireEvent.click(within(strip()).getByRole("button", { name }));
};
const bar = (): HTMLElement =>
  screen.getByRole("contentinfo", { name: "Durum çubuğu" });

/** A contract with an approved payment, and one more that waits. */
const paidSite = () => {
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
  const measured = (measured_on: string): void => {
    const { id } = site.add("measurement.measurement", {
      contract,
      line,
      measured_on,
      qty: four(10),
    });
    site.call("measurement.approve", { id });
  };
  return { contract, measured, site };
};

it("opens the list a figure of the bar is of", async () => {
  const { site } = paidSite();
  await openProgram("Raporlar", { site });
  for (const [label, page, tab] of [
    ["Süren iş", "Sözleşmeler", /^Devam eden/],
    ["Onay bekleyen", "Hakedişler", /^Onay bekleyen/],
    ["Alacak", "Hakedişler", /^Onaylı(?! taşeron)/],
    ["Borç", "Hakedişler", /^Onaylı taşeron/],
  ] as const) {
    const figure = await within(bar()).findByRole("button", {
      name: new RegExp(`^${label}`),
    });
    fireEvent.click(figure);
    await screen.findByRole("heading", { name: page });
    const chosen = await screen.findByRole("tab", {
      name: tab,
      selected: true,
    });
    if (label === "Süren iş" || label === "Onay bekleyen")
      await waitFor(() => {
        const said = figure.querySelector("strong")?.textContent;
        expect(said).toMatch(/^\d+$/);
        expect(chosen.textContent).toContain(said);
      });
  }
  // One tab of a page, however often it is asked for.
  expect(
    within(strip()).getAllByRole("button", { name: "Hakedişler" })
  ).toHaveLength(1);
});

it("keeps what was searched while another tab is looked at", async () => {
  await openProgram("Sözleşmeler");
  const search = await within(pane()).findByRole("searchbox");
  fireEvent.change(search, { target: { value: "okul" } });
  fireEvent.click(screen.getByRole("link", { name: "Keşifler" }));
  await screen.findByRole("heading", { name: "Keşifler" });
  openTab("Sözleşmeler");
  await screen.findByRole("heading", { name: "Sözleşmeler" });
  expect(within(pane()).getByRole<HTMLInputElement>("searchbox").value).toBe(
    "okul"
  );
});

it("closes the window of a new estimate before its page opens", async () => {
  const site = openSite();
  await openProgram("Keşifler", { site });
  fireEvent.click(
    (await screen.findAllByRole("button", { name: "Yeni keşif" }))[0]!
  );
  const [name] = await within(await screen.findByRole("dialog")).findAllByRole(
    "textbox"
  );
  fireEvent.change(name!, { target: { value: "Depo" } });
  await click("Keşfi aç");
  await screen.findByRole("heading", { name: "Depo" });
  openTab("Keşifler");
  await screen.findByRole("heading", { name: "Keşifler" });
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(site.list("estimate.estimate").total).toBe(1);
});

it("goes back to the list from a record that is deleted", async () => {
  const site = openSite();
  site.add("estimate.estimate", { name: "Depo" });
  await openProgram("Keşifler", { site });
  fireEvent.click(await within(pane()).findByText("Depo"));
  await screen.findByRole("heading", { name: "Depo" });
  await more("Sil");
  fireEvent.click(
    within(await screen.findByRole("dialog")).getByRole("button", {
      name: "Sil",
    })
  );
  await screen.findByRole("heading", { name: "Keşifler" });
  expect(
    within(strip()).queryByRole("button", { name: "Keşif · Depo" })
  ).toBeNull();
  // Its tab is closed: "Geri al" opens the page again, from whatever screen is on view.
  fireEvent.click(screen.getByRole("link", { name: "Raporlar" }));
  await screen.findByRole("heading", { name: "Raporlar" });
  fireEvent.click(await screen.findByRole("button", { name: "Geri al" }));
  await screen.findByRole("heading", { name: "Depo" });
});

it("looks at a found item once: what is typed there since stays", async () => {
  const site = openSite();
  const list = site.priceList();
  site.item(list, "D.1", 100);
  await openProgram("Bugün", { site });
  fireEvent.change(await screen.findByRole("combobox", { name: /ara/i }), {
    target: { value: "D.1" },
  });
  fireEvent.mouseDown(await screen.findByRole("option", { name: /D\.1/ }));
  await screen.findByRole("heading", { name: "Poz ve fiyatlar" });
  const search = (): HTMLInputElement =>
    within(pane()).getByRole<HTMLInputElement>("searchbox");
  await waitFor(() => {
    expect(search().value).toBe("D.1");
  });
  fireEvent.change(search(), { target: { value: "S" } });
  openTab("Bugün");
  await screen.findByRole("heading", { name: "Bugün" });
  openTab("Poz ve fiyatlar");
  await screen.findByRole("heading", { name: "Poz ve fiyatlar" });
  expect(search().value).toBe("S");
});
