import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  ATTACHMENTS_CHANNEL,
  CONSTRUCTION_CHANNELS,
  defineConstructionProgram,
  MEASUREMENT_TARGET,
  MODULE_LIST,
  OUTPUT_NAMES,
} from "@handijitcom/engine-project-and-records";
import { constructionProgramOptions } from "@handijitcom/engine-project-and-records/main";
import {
  CONSTRUCTION_PRELOAD_CHANNELS,
  exposeConstructionProgramBridge,
} from "@handijitcom/engine-project-and-records/preload";
import { contextBridge } from "electron";
import { describe, expect, it, onTestFinished } from "vitest";

import { openSite } from "../support/construction";

const SPEC = { id: "deneme", name: "Deneme", glyph: "program-frame" };
const program = defineConstructionProgram(SPEC);

it("gives startProgram the page's channels, the guarded writes and the outputs' names", () => {
  const options = constructionProgramOptions(program);
  expect(options.channels).toEqual(CONSTRUCTION_CHANNELS.all);
  expect(options.writeChannels).toEqual(
    expect.arrayContaining([...CONSTRUCTION_CHANNELS.writes])
  );
  const { titleOf } = options.outputs(undefined as never);
  for (const [output, name] of Object.entries(OUTPUT_NAMES))
    expect(titleOf?.(output)).toBe(name);
  expect(titleOf?.("unknown")).toBeUndefined();
});

it("prepares the day every morning", () => {
  const { jobs } = constructionProgramOptions(program);
  expect(
    jobs({ request: () => Promise.resolve() } as never).map(
      ({ label }) => label
    )
  ).toEqual(["Günün hazırlığı"]);
});

describe("the files beside a measurement", () => {
  type Reply = { ok: boolean; value?: unknown[]; error?: object };

  it("are kept by main; its paper has the pictures, a read-only program only opens them", async () => {
    const site = openSite();
    const desk = mkdtempSync(join(tmpdir(), "files-"));
    onTestFinished(() => rmSync(desk, { recursive: true }));
    const papers = Object.entries({
      "kroki.jpg": "\u00ff\u00d8\u00ff\u00e0 photo",
      "tutanak.pdf": "%PDF-1.4\n%%EOF\n",
    }).map(([name, content]) => {
      const path = join(desk, name);
      writeFileSync(path, content, "latin1");
      return path;
    });
    let isReadOnly = false;
    const options = constructionProgramOptions(program);
    const folder = site.attachmentDirectory;
    const handlers = options.extension?.handlers({
      data: {
        request: ({ channel, input }: { channel: string; input: unknown }) =>
          Promise.resolve(site.answer(channel, input)),
      },
      dialog: {
        showOpenDialog: () =>
          Promise.resolve({ canceled: false, filePaths: papers }),
      },
      folders: { folder, attachments: folder, backups: folder },
      guard: {
        check: (channel: string) =>
          isReadOnly && [...options.writeChannels].includes(channel)
            ? { ok: false, code: "READ_ONLY", message: "Salt okunur" }
            : null,
      },
      window: () => null,
    } as never) as unknown as Record<string, (input: object) => Promise<Reply>>;
    const call = handlers[ATTACHMENTS_CHANNEL] as (
      input: object
    ) => Promise<Reply>;
    const entity = {
      type: MEASUREMENT_TARGET,
      id: "01a29fd0-602b-724e-9691-69c12b4c204c",
    };
    expect(await call({ method: "pick", args: [{ entity }] })).toMatchObject({
      ok: true,
    });
    const list = { method: "list", args: [entity] };
    expect((await call(list)).value).toHaveLength(2);

    const { prepare } = options.outputs(undefined as never);
    const sheet = { output: "measurement-sheet", record: entity.id };
    expect(await prepare?.(sheet)).toEqual({
      ...sheet,
      params: {
        images: [
          {
            title: expect.stringContaining("kroki") as string,
            image: expect.stringMatching(/^data:image\//u) as string,
          },
        ],
      },
    });
    const other = { output: "green-book", record: "sözleşme" };
    expect(await prepare?.(other)).toBe(other);

    isReadOnly = true;
    expect((await call(list)).value).toHaveLength(2);
    expect(await call({ method: "pick", args: [{ entity }] })).toMatchObject({
      ok: false,
      error: { code: "READ_ONLY" },
    });
  });

  it("are not there in a program without the module", async () => {
    const { extension, outputs } = constructionProgramOptions(
      defineConstructionProgram({
        ...SPEC,
        modules: MODULE_LIST.filter((module) => module !== "attachments"),
      })
    );
    expect(extension).toBeUndefined();
    const sheet = { output: "measurement-sheet", record: "a" };
    expect(await outputs(undefined as never).prepare?.(sheet)).toBe(sheet);
  });
});

it("exposes one bridge, window.desktop, with main's channel for the files", () => {
  exposeConstructionProgramBridge();
  expect(contextBridge.exposeInMainWorld).toHaveBeenCalledWith(
    "desktop",
    expect.anything()
  );
  expect(Object.keys(CONSTRUCTION_PRELOAD_CHANNELS.invoke)).toEqual([
    ATTACHMENTS_CHANNEL,
  ]);
});
