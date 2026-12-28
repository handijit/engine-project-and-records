import { CONSTRUCTION_SAMPLE } from "@handijitcom/engine-project-and-records/sqlite";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { openSite } from "../support/construction";
import type { Row } from "../support/construction";
import { click, openProgram } from "../support/screen";

const sampled = () => {
  const site = openSite({ sector: { sample: CONSTRUCTION_SAMPLE } });
  site.call("sample.load");
  const waited = (money: string): Row =>
    site.list("payment.payment", { filters: { money: [money] } })
      .rows[0] as Row;
  return { site, waited };
};
const amountIn = async (value: string): Promise<void> => {
  const dialog = within(await screen.findByRole("dialog"));
  fireEvent.change(dialog.getByLabelText(/^Tutar/), { target: { value } });
  fireEvent.click(dialog.getByRole("button", { name: "Kaydet" }));
};
/** Opens the one payment a tab of Hakedişler has. */
const openWaited = async (tab: RegExp): Promise<void> => {
  fireEvent.click(await screen.findByRole("tab", { name: tab }));
  await waitFor(() => {
    expect(screen.getAllByRole("row")).toHaveLength(2);
  });
  const row = within(screen.getAllByRole("row")[1] as HTMLElement);
  fireEvent.click(row.getAllByRole("button")[0] as HTMLElement);
};

describe("the money of a payment", { timeout: 30_000 }, () => {
  it("is written on its page with what is left filled in, removed and brought back", async () => {
    const { site, waited } = sampled();
    const { id } = waited("receivable");
    const read = () => site.get("payment.payment", id);
    const left = read()["left"] as number;
    await openProgram("Hakedişler", { site });
    await openWaited(/^Parası gelmeyen/);
    await click("Para geldi");
    const dialog = within(await screen.findByRole("dialog"));
    expect(
      (dialog.getByLabelText(/^Tutar/) as HTMLInputElement).value
    ).not.toBe("");
    fireEvent.click(dialog.getByRole("button", { name: "Kaydet" }));
    await screen.findByText("Gelen para yazıldı.");
    expect(read()["left"]).toBe(0);
    await screen.findAllByText(/kalan 0,00/);
    fireEvent.click(
      (await screen.findAllByRole("button", { name: /: sil$/ }))[1]!
    );
    await screen.findByText("Para satırı silindi.");
    expect(read()["left"]).toBe(left);
    await click("Geri al");
    await waitFor(() => {
      expect(read()["left"]).toBe(0);
    });
  });

  it("asks once about more than a subcontractor is owed", async () => {
    const { site, waited } = sampled();
    const { id } = waited("payable");
    await openProgram("Hakedişler", { site });
    await openWaited(/^Ödenmeyen taşeron/);
    await screen
      .findByText("Bu hakedişe henüz ödeme yazılmadı.")
      .catch(() => undefined);
    await click("Ödedim");
    await amountIn("9000000");
    await screen.findByText(/Fazla mı ödediniz\?/);
    await click(/yine de/i);
    await screen.findByText("Ödeme yazıldı.");
    expect(site.get("payment.payment", id)["left"]).toBeLessThan(0);
    await screen.findAllByText(/ fazla/);
  });
});
