import {
  DOCUMENT_CHOICE_CHANNELS,
  documentChoiceOps,
} from "@handijitcom/doc-template/sqlite";
import {
  operation,
  operationTable,
  settingsOps,
} from "@handijitcom/engine-kit/sqlite";
import type { OperationTable } from "@handijitcom/engine-kit/sqlite";
import { z } from "zod";

import type { ConstructionWorld } from "../world";

/** A message text of Ayarlar › Mesaj metinleri: never empty. */
const messageText = z
  .string()
  .trim()
  .min(1, "Mesaj metni boş kalmaz.")
  .max(4000);

/** The rule of a setting's value, by its key; a setting without one keeps any JSON value. */
const schemaOf = (key: string): z.ZodType | undefined =>
  key.startsWith("messaging.text.") ? messageText : undefined;

const outputItem = z.object({
  output: z.string(),
  record: z.string(),
  layout: z.string().optional(),
  params: z.record(z.string(), z.unknown()).optional(),
});

/** `core`: the settings, the program's words and the outputs main asks for. */
const coreModule = ({
  operations,
  outputs,
  program,
  settings,
}: ConstructionWorld): OperationTable => {
  const choices = documentChoiceOps(outputs);
  return {
    ...settingsOps(operations, {
      settings,
      schemaOf,
      terms: program.terms,
    }),
    ...operationTable(operations, "core", {
      /**
       * Ayarlar's document choices: the logo, the phone and the note. The signatures of a payment's
       * papers and the sketches of a measurement's are always printed.
       */
      [DOCUMENT_CHOICE_CHANNELS.get]: operation({
        input: z.unknown(),
        run: choices.get,
      }),
      [DOCUMENT_CHOICE_CHANNELS.save]: operation({
        input: z.unknown(),
        undo: "Belge seçenekleri değişti",
        run: choices.save,
      }),
      "outputs.render": operation({ input: outputItem, run: outputs.render }),
      "outputs.merge": operation({
        input: z.object({ items: z.array(outputItem).min(1) }),
        run: ({ items }) => outputs.merge(items),
      }),
      "outputs.excel": operation({ input: outputItem, run: outputs.excel }),
    }),
  };
};

export { coreModule };
