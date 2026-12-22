import {
  createOperationJobs,
  engineProgramOptions,
} from "@handijitcom/app-kit/program";
import type { ProgramOptions } from "@handijitcom/app-kit/program";
import { createAttachmentExtension } from "@handijitcom/domain-attachment/electron";
import type { ConstructionProgramDefinition } from "@handijitcom/engine-project-and-records";
import {
  ATTACHMENTS_CHANNEL,
  CONSTRUCTION_CHANNELS,
  MEASUREMENT_TARGET,
  OUTPUT_NAMES,
} from "@handijitcom/engine-project-and-records";
import { app, nativeImage, shell } from "electron";

type ConstructionProgramOptions = ReturnType<typeof engineProgramOptions> &
  Required<Pick<ProgramOptions, "jobs" | "outputs">> &
  Pick<ProgramOptions, "extension">;

/** The longest side of a photo on paper, in pixels. */
const PRINT_SIDE = 1_200;

/**
 * The engine's part of app-kit's `startProgram`: the page's channels, those the licence guard
 * refuses in read-only mode, the day's work, the files kept beside a measurement, and the outputs'
 * names with the pictures a measurement's paper has.
 */
const constructionProgramOptions = (
  program: ConstructionProgramDefinition
): ConstructionProgramOptions => {
  const files = program.isModuleOn("attachments")
    ? createAttachmentExtension({
        channel: ATTACHMENTS_CHANNEL,
        electron: { app, nativeImage, shell },
      })
    : null;
  return {
    ...engineProgramOptions({
      channels: CONSTRUCTION_CHANNELS,
      mainWrites: [ATTACHMENTS_CHANNEL],
      modules: program.modules,
    }),
    ...(files === null
      ? {}
      : {
          extension: files as unknown as NonNullable<
            ProgramOptions["extension"]
          >,
        }),
    outputs: () => ({
      titleOf: (output) => OUTPUT_NAMES[output],
      prepare: async (item) => {
        if (files === null || item.output !== "measurement-sheet") return item;
        const kept = await (
          await files.service()
        ).printables({
          entity: { type: MEASUREMENT_TARGET, id: item.record },
          maxSide: PRINT_SIDE,
        });
        return {
          ...item,
          params: {
            ...item.params,
            // What is no picture (a scanned PDF) stays in the program.
            images: kept.flatMap(({ document, image }) =>
              image === null ? [] : [{ title: document.title, image }]
            ),
          },
        };
      },
    }),
    jobs: (data) =>
      createOperationJobs(
        data,
        [
          {
            channel: "shell.day.start",
            label: "Günün hazırlığı",
            schedule: { kind: "daily", at: "06:00" },
          },
        ],
        program.modules
      ),
  };
};

export type { ConstructionProgramOptions };
export { constructionProgramOptions };
