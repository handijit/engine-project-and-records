import { CONSTRUCTION_SAMPLE } from "@handijitcom/engine-project-and-records/sqlite";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { openSite } from "../support/construction";
import { click, openProgram } from "../support/screen";

const sampled = () => {
  const site = openSite({ sector: { sample: CONSTRUCTION_SAMPLE } });
  site.call("sample.load");
  return site;
};

describe("Bugün", { timeout: 30_000 }, () => {
  it("counts what waits and opens each where it is done", async () => {
    await openProgram("Bugün", { site: sampled() });
    const box = async (name: RegExp) => screen.findByRole("button", { name });
    expect((await box(/Hakediş dönemi gelen sözleşme/)).textContent).toContain(
      "2"
    );
    expect((await box(/Onay bekleyen ataşman/)).textContent).toContain("5");
    expect((await box(/İade edilen ataşman/)).textContent).toContain("1");
    expect((await box(/Onay bekleyen hakediş/)).textContent).toContain("1");
    expect((await box(/Parası gelmeyen hakediş/)).textContent).toContain("1");
    const line = (await screen.findByText(/^4. hakediş onay bekliyor/)).closest(
      "li"
    ) as HTMLElement;
    fireEvent.click(within(line).getAllByRole("button")[0] as HTMLElement);
    await screen.findByRole("tab", { name: "Yapılan işler" });
  });

  it("lists ten of what waits and brings the rest when asked", async () => {
    const site = openSite();
    const employer = site.firm("İdare").id;
    for (let index = 1; index <= 15; index += 1)
      site.contract({
        name: `İş ${String(index)}`,
        employer,
        end_on: "2026-04-01",
      });
    await openProgram("Bugün", { site });
    await screen.findByRole("heading", { name: "Bekleyenler" });
    const late = () => screen.getAllByText("Süresi geçti");

    expect(late()).toHaveLength(10);
    await click("Daha fazla göster");
    expect(late()).toHaveLength(15);
  });

  it("starts a measurement at once with Ctrl+N", async () => {
    await openProgram("Bugün", { site: sampled() });
    await screen.findByRole("button", { name: "Ataşman gir" });
    fireEvent.keyDown(document.body, { key: "n", code: "KeyN", ctrlKey: true });
    const dialog = await screen.findByRole("dialog");
    await within(dialog).findByRole("combobox", { name: /Kalem/ });
  });

  it("asks for a contract in an empty file", async () => {
    await openProgram("Bugün");
    await click("Yeni sözleşme");
    await screen.findByRole("heading", { level: 1, name: "Yeni sözleşme" });
  });
});

describe("a contract's follow-up", { timeout: 30_000 }, () => {
  it("shows its subcontracts and its schedule beside the work", async () => {
    await openProgram("Sözleşmeler", { site: sampled() });
    await screen.findByText("2. hakedişin dönemi geldi");
    fireEvent.click(
      await screen.findByText("24 derslikli okul binası yapım işi")
    );
    fireEvent.click(await screen.findByRole("tab", { name: /Taşeronlar/ }));
    const compare = await screen.findByRole("table", {
      name: "Poz karşılaştırması",
    });
    expect(within(compare).getAllByText("Aşım yok")).toHaveLength(3);
    fireEvent.click(await screen.findByRole("tab", { name: "İş programı" }));
    const table = await screen.findByRole("table", {
      name: "Programa göre durum",
    });
    await waitFor(() =>
      expect(within(table).getAllByRole("row").length).toBeGreaterThan(18)
    );
    expect(within(table).getByText("Geride")).toBeTruthy();
    expect(within(table).getByText("İleride")).toBeTruthy();
    // Every month up to today is behind the program or ahead of it.
    expect(within(table).queryByText(/geride|ileride/)).toBeNull();
  });

  it("opens a report with its rows", async () => {
    await openProgram("Raporlar", { site: sampled() });
    fireEvent.click(await screen.findByText("Sözleşmelerin genel özeti"));
    await screen.findByText("24 derslikli okul binası yapım işi");
  });
});
