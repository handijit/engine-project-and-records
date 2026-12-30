// A tour points at what is on view: a list left open in a tab behind stays in the document.
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { expect, it, onTestFinished } from "vitest";

import { toursOf } from "../../lib/react/tours";
import { four, openSite } from "../support/construction";
import { openProgram, pane } from "../support/screen";

/** What the browser answers and jsdom does not: a tab behind the open one is not displayed. */
const isShown = (element: Element): boolean =>
  getComputedStyle(element).display !== "none" &&
  (element.parentElement === null || isShown(element.parentElement));

it("finds the main contract in the list on view alone", async () => {
  Object.assign(Element.prototype, {
    checkVisibility(this: Element): boolean {
      return isShown(this);
    },
  });
  onTestFinished(() => {
    Reflect.deleteProperty(Element.prototype, "checkVisibility");
  });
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
  site.add("measurement.measurement", {
    contract,
    line,
    measured_on: "2026-06-10",
    qty: four(10),
  });
  const { open } = toursOf([])
    .find(({ id }) => id === "subcontracts")
    ?.steps.at(0) as { readonly open: () => Element | null };
  await openProgram("Sözleşmeler", { site });
  await waitFor(() => expect(open()?.textContent).toContain("Ana sözleşme"));
  const row = open();
  expect(pane().contains(row)).toBe(true);

  fireEvent.click(screen.getByRole("link", { name: "Ataşmanlar" }));
  await screen.findByRole("heading", { name: "Ataşmanlar" });
  await waitFor(() =>
    expect(pane().querySelectorAll("tbody tr").length).toBeGreaterThan(0)
  );
  expect(row?.isConnected).toBe(true);
  expect(pane().contains(row)).toBe(false);
  expect(open()).toBeNull();
}, 60_000);
