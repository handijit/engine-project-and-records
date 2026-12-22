import {
  defineConstructionProgram,
  OUTPUT_NAMES,
  CONSTRUCTION_CHANNELS,
} from "@handijitcom/engine-project-and-records";
import { constructionProgramOptions } from "@handijitcom/engine-project-and-records/main";
import { exposeConstructionProgramBridge } from "@handijitcom/engine-project-and-records/preload";
import { contextBridge } from "electron";
import { expect, it } from "vitest";

const program = defineConstructionProgram({
  id: "deneme",
  name: "Deneme",
  glyph: "program-frame",
});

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

it("exposes one bridge, window.desktop", () => {
  exposeConstructionProgramBridge();
  expect(contextBridge.exposeInMainWorld).toHaveBeenCalledWith(
    "desktop",
    expect.anything()
  );
});
