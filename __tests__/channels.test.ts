/// <reference types="vite/client" />
// Main passes on only the channels of the list; the engine's other tests call the data process
// directly and would not see one left out.
import { auditEngineChannels } from "@handijitcom/engine-kit/testing";
import {
  CONSTRUCTION_CHANNELS,
  SETTING_DEFAULTS,
} from "@handijitcom/engine-project-and-records";
import { expect, it } from "vitest";

import { openSite } from "./support/construction";

it("lists every operation of the data process, and the screens call only listed ones", () => {
  expect(
    auditEngineChannels({
      channels: CONSTRUCTION_CHANNELS,
      operations: openSite().engine().ops,
      pages: import.meta.glob<string>("../lib/react/**/*.{ts,tsx}", {
        query: "?raw",
        import: "default",
        eager: true,
      }),
      names: Object.keys(SETTING_DEFAULTS),
    })
  ).toEqual([]);
});
