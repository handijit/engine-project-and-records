// The engine's screens over a real file: the page, the frame and the data process, without
// Electron (host/ drives the built program).
import { wireRows } from "@handijitcom/data";
import { defineConstructionProgram } from "@handijitcom/engine-project-and-records";
import { ConstructionProgram } from "@handijitcom/engine-project-and-records/react";
import { fireEvent, render, screen } from "@testing-library/react";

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
  }: {
    readonly site?: Site;
    readonly sheet?: readonly (readonly string[])[];
  } = {}
): Promise<Site> => {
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
      if (channel === "program:seen")
        return Promise.resolve(["first-run", "tour-offer"]);
      if (channel === "transfer:read-sheet")
        return Promise.resolve({
          fileName: "liste.xlsx",
          sheets: [{ name: "Liste", rows: wireRows(sheet) }],
          error: null,
        });
      return Promise.resolve(null);
    },
  };
  Object.assign(window, {
    desktop: {
      invoke: channels(
        (channel) => () => Promise.resolve(WINDOW[channel] ?? null)
      ),
      on: channels(() => () => () => undefined),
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
/** The cell of a grid at a place, `row:column`. */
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

export { cell, click, openProgram, type };
