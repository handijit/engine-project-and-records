// The engine's screens over a real file: the page, the frame and the data process, without
// Electron (host/ drives the built program).
import { wireRows } from "@handijitcom/data";
import { defineConstructionProgram } from "@handijitcom/engine-project-and-records";
import { ConstructionProgram } from "@handijitcom/engine-project-and-records/react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { onTestFinished, vi } from "vitest";

import { openSite } from "./construction";
import type { Site } from "./construction";

const PROGRAM = defineConstructionProgram({
  id: "deneme",
  name: "Deneme",
  glyph: "program-frame",
});

const LICENSE = {
  status: "active",
  holder: null,
  keyLast4: null,
  expiresAt: null,
  daysLeft: null,
  lastCheckedAt: null,
  isLocal: true,
  activation: { pending: false, error: null },
};
const UPDATE = {
  status: "idle",
  revision: 1,
  currentVersion: "0.1.0",
  policy: {
    verdict: "supported",
    latestVersion: null,
    minSupportedVersion: null,
    checkedAt: null,
  },
  checkedAt: null,
  isInstallPending: false,
};
/** What the window's own channels answer. */
const WINDOW: Readonly<Record<string, unknown>> = {
  "license:get-state": LICENSE,
  "update:get-state": UPDATE,
  "core-theme:get": { preference: "light", resolved: "light" },
};
/** Who hears that the licence's state changed. */
const licenceListeners = new Set<(state: unknown) => void>();
/** The licence is taken back while the program is open: from then on it is read-only. */
const revokeLicence = (): void => {
  act(() => {
    for (const listener of licenceListeners)
      listener({ ...LICENSE, status: "revoked" });
  });
};
/** The channels the preload exposes, each answered by `answer`. */
const channels = (answer: (channel: string) => unknown): object =>
  new Proxy(
    {},
    {
      get: (_target, channel) => answer(String(channel)),
      getOwnPropertyDescriptor: (_target, channel) => ({
        configurable: true,
        enumerable: true,
        value: answer(String(channel)),
      }),
    }
  );

/** The program open on a menu item over a real file; `sheet` is the file its imports are given. */
const openProgram = async (
  menu: string,
  {
    site = openSite(),
    sheet = [],
    sheetError = null,
    printer = () => ({ printed: true, error: null }),
  }: {
    readonly site?: Site;
    readonly sheet?: readonly (readonly string[])[];
    /** Why the chosen file cannot be read. */
    readonly sheetError?: string | null;
    /** What the system's print dialog answers. */
    readonly printer?: () => { printed: boolean; error: string | null };
  } = {}
): Promise<Site> => {
  // The page's day is the file's: the computer's own would be another from the next midnight on.
  vi.useFakeTimers({ toFake: ["Date"], now: site.clock.now });
  onTestFinished(() => {
    vi.useRealTimers();
  });
  site.call("shell.firstRun.done");
  const bridge = {
    invoke: (channel: string, input?: unknown): Promise<unknown> => {
      if (channel === "program:invoke") {
        const asked = input as { channel: string; input?: unknown };
        return Promise.resolve(site.answer(asked.channel, asked.input));
      }
      if (channel === "program:info")
        return Promise.resolve({
          version: "0.1.0",
          license: { status: "valid" },
          isReadOnly: false,
          platform: "win32",
        });
      if (channel === "encryption:state")
        return Promise.resolve({ status: "off" });
      if (channel === "outputs:render") {
        const [item] = (input as { items: unknown[] }).items;
        const { ok, value } = site.answer("outputs.render", item) as {
          ok: boolean;
          value: object;
        };
        return Promise.resolve({
          document: ok ? value : null,
          error: ok ? null : "Belge hazırlanamadı.",
        });
      }
      if (channel === "document:preview")
        return Promise.resolve({ url: "about:blank" });
      if (channel === "document:print") return Promise.resolve(printer());
      if (channel === "document:save-pdf")
        return Promise.resolve({ fileName: "Dilekçe.pdf", error: null });
      if (channel === "program:seen")
        return Promise.resolve(["first-run", "tour-offer"]);
      if (channel === "transfer:read-sheet")
        return Promise.resolve({
          fileName: "liste.xlsx",
          sheets:
            sheetError === null
              ? [{ name: "Liste", rows: wireRows(sheet) }]
              : [],
          error: sheetError,
        });
      return Promise.resolve(null);
    },
  };
  Object.assign(window, {
    desktop: {
      invoke: channels(
        (channel) => () => Promise.resolve(WINDOW[channel] ?? null)
      ),
      on: channels((channel) => (listener: (state: unknown) => void) => {
        if (channel !== "license:state-changed") return () => undefined;
        licenceListeners.add(listener);
        return () => licenceListeners.delete(listener);
      }),
    },
  });
  render(<ConstructionProgram program={PROGRAM} bridge={bridge} />);
  fireEvent.click(await screen.findByRole("link", { name: menu }));
  await screen.findByRole("heading", { name: menu });
  return site;
};

/** Presses the button of a name once it is there. */
const click = async (name: string | RegExp): Promise<void> => {
  fireEvent.click(await screen.findByRole("button", { name }));
};

/** Chooses an action of the page's "Diğer işlemler" menu. */
const more = async (name: string | RegExp): Promise<void> => {
  await click("Diğer işlemler");
  fireEvent.click(await screen.findByRole("menuitem", { name }));
};
/** The screen of the tab on view; the others stay in the document as they were left. */
const pane = (): HTMLElement =>
  [...document.querySelectorAll<HTMLElement>(".hd-app-shell__content")].find(
    ({ style }) => style.display !== "none"
  ) as HTMLElement;
/** The cell of a grid at a place, `row:column`. */
const cell = (at: string): HTMLElement =>
  pane().querySelector(`[data-cell="${at}"]`) as HTMLElement;
/** Types into the cell at a place and leaves it by a key. */
const type = async (at: string, label: string, value: string) => {
  fireEvent.click(cell(at));
  fireEvent.keyDown(cell(at), { key: "Enter" });
  const editor = await screen.findByRole("textbox", { name: label });
  fireEvent.change(editor, { target: { value } });
  fireEvent.keyDown(editor, { key: "Tab" });
};
/** Opens a table's cell, by its column and what it shows, types in it and takes it with Enter. */
const fill = async (
  name: RegExp,
  label: string,
  value: string
): Promise<void> => {
  await click(name);
  const field = await screen.findByRole("textbox", { name: label });
  fireEvent.change(field, { target: { value } });
  fireEvent.keyDown(field, { key: "Enter" });
};

export { cell, click, fill, more, openProgram, pane, revokeLicence, type };
