import "@handijitcom/engine-project-and-records/styles.css";

import type { ProgramBridge } from "@handijitcom/app-kit";
import { createClient } from "@handijitcom/electron/renderer";
import { ConstructionProgram } from "@handijitcom/engine-project-and-records/react";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import { PROGRAM } from "../../program";

createRoot(document.getElementById("root") as HTMLElement).render(
  <StrictMode>
    <ConstructionProgram
      program={PROGRAM}
      bridge={createClient() as unknown as ProgramBridge}
    />
  </StrictMode>
);
