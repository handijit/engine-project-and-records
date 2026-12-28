// A choice changes and its answer comes late: a form writes nothing of the choice before it.
import {
  act,
  fireEvent,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { expect, it, vi } from "vitest";

import { four, openSite } from "../support/construction";
import type { Site } from "../support/construction";
import { click, more, openProgram } from "../support/screen";

/** The channel answers from now on when the test says so. */
const hold = (site: Site, slow: string) => {
  const own = site.answer.bind(site);
  const waiting: (() => void)[] = [];
  vi.spyOn(site, "answer").mockImplementation(((
    channel: string,
    input: unknown
  ) => {
    const given = own(channel, input);
    return channel === slow
      ? new Promise((resolve) => {
          waiting.push(() => resolve(given));
        })
      : given;
  }) as never);
  return {
    waiting,
    answer: () =>
      act(async () => {
        for (const go of waiting.splice(0)) go();
        await Promise.resolve();
      }),
  };
};
const wallOf = (site: Site, contract: string, code: string): string =>
  site.add("contract.line", {
    contract,
    group_name: "Duvar işleri",
    code,
    description: `${code} duvarı`,
    unit: "m²",
    contract_qty: four(50),
    unit_price: four(100),
  }).id;
/** Two open jobs, a wall in each. */
const openJobs = () => {
  const site = openSite();
  const first = site.contract({ name: "Okul binası" }).id;
  const second = site.contract({ name: "Hastane" }).id;
  return {
    site,
    first,
    second,
    wall: wallOf(site, first, "D.1"),
    other: wallOf(site, second, "H.1"),
  };
};
const openForm = async (name: string) => {
  fireEvent.click((await screen.findAllByRole("button", { name }))[0]!);
  return within(await screen.findByRole("dialog"));
};
const choose = async (
  dialog: ReturnType<typeof within>,
  field: RegExp,
  name: RegExp
): Promise<void> => {
  fireEvent.click(dialog.getByRole("combobox", { name: field }));
  fireEvent.click(await screen.findByRole("option", { name }));
};
const submit = (): Promise<void> =>
  act(async () => {
    fireEvent.submit(
      screen.getByRole("dialog").querySelector("form") as HTMLFormElement
    );
    await new Promise((resolve) => setTimeout(resolve, 50));
  });

it("offers no line of the contract before", async () => {
  const { site } = openJobs();
  await openProgram("Ataşmanlar", { site });
  const dialog = await openForm("Ataşman gir");
  await dialog.findByDisplayValue("Okul binası");
  const held = hold(site, "measurement.context");
  await choose(dialog, /Sözleşme/, /Hastane/);
  await waitFor(() => {
    expect(held.waiting).toHaveLength(1);
  });
  fireEvent.click(dialog.getByRole("combobox", { name: /Kalem/ }));
  expect(screen.queryByRole("option", { name: /D\.1/ })).toBeNull();
  await held.answer();
  fireEvent.click(await screen.findByRole("option", { name: /H\.1/ }));
  await click("Devam et");
  await waitFor(() => {
    expect(site.list("measurement.measurement").rows).toMatchObject([
      { contract_name: "Hastane", line_code: "H.1" },
    ]);
  });
});

it("keeps a measurement's subcontractor when it is saved before the contract is read", async () => {
  const { first, site, wall } = openJobs();
  const sub = site.contract({
    role: "subcontract",
    parent: first,
    contractor: site.firm("Usta Duvar", "subcontractor").id,
    name: "Duvar taşeronu",
    is_public: false,
    announced_on: null,
  });
  wallOf(site, sub.id, "D.1");
  const { id } = site.add("measurement.measurement", {
    contract: first,
    line: wall,
    measured_on: "2026-05-20",
    qty: four(12),
    subcontract: sub.id,
  });
  const takerOf = (): unknown =>
    site.get("measurement.measurement", id)["subcontract"];
  await openProgram("Ataşmanlar", { site });
  fireEvent.click(await screen.findByText("ATŞ-000001"));
  await screen.findByRole("tab", { name: /Bilgiler|Ölçüler|Metraj/ });
  const held = hold(site, "measurement.context");
  await more(/düzenle|Düzelt|Bilgiler/);
  await screen.findByRole("dialog");
  await submit();
  expect(takerOf()).toBe(sub.id);
  await held.answer();
  await submit();
  expect(takerOf()).toBe(sub.id);
});

it("opens no payment by the period of the contract before", async () => {
  const { site } = openJobs();
  await openProgram("Hakedişler", { site });
  const dialog = await openForm("Yeni hakediş");
  await dialog.findByText(/^1\. hakediş; dönem/);
  const held = hold(site, "payment.next");
  await choose(dialog, /Sözleşme/, /Hastane/);
  await submit();
  expect(dialog.queryByText(/^1\. hakediş; dönem/)).toBeNull();
  expect(site.list("payment.payment").rows).toEqual([]);
  await held.answer();
  await dialog.findByText(/^1\. hakediş; dönem/);
  await submit();
  await waitFor(() => {
    expect(site.list("payment.payment").rows).toMatchObject([
      { contract_name: "Hastane" },
    ]);
  });
});

it("says that an estimate without lines brings none to the contract", async () => {
  const site = openSite();
  site.add("estimate.estimate", { name: "Boş keşif" });
  await openProgram("Keşifler", { site });
  fireEvent.click(await screen.findByText("Boş keşif"));
  await more("Sözleşmeye aktar");
  const source = await screen.findByRole("combobox", {
    name: /Kalemler nereden/,
  });
  expect(source.textContent).toContain("Sözleşmede kendim yazacağım");
});
