import {
  createOperationJobs,
  engineProgramOptions,
} from "@handijitcom/app-kit/program";
import type { ProgramOptions } from "@handijitcom/app-kit/program";
import type { ConstructionProgramDefinition } from "@handijitcom/engine-project-and-records";
import {
  OUTPUT_NAMES,
  CONSTRUCTION_CHANNELS,
} from "@handijitcom/engine-project-and-records";

type ConstructionProgramOptions = ReturnType<typeof engineProgramOptions> &
  Required<Pick<ProgramOptions, "jobs" | "outputs">>;

/**
 * The engine's part of app-kit's `startProgram`: the page's channels, those the licence guard
 * refuses in read-only mode, and the outputs' names.
 */
const constructionProgramOptions = (
  program: ConstructionProgramDefinition
): ConstructionProgramOptions => ({
  ...engineProgramOptions({
    channels: CONSTRUCTION_CHANNELS,
    modules: program.modules,
  }),
  outputs: () => ({ titleOf: (output: string) => OUTPUT_NAMES[output] }),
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
});

export type { ConstructionProgramOptions };
export { constructionProgramOptions };
