// The host's data process (Electron's utility process).
import { serveDataProcess } from "@handijitcom/data/electron";
import { createConstructionDataHost } from "@handijitcom/engine-project-and-records/sqlite";

import { PROGRAM } from "../../program";

declare const __DOCUMENT_CSS__: string;

serveDataProcess(
  process.parentPort,
  createConstructionDataHost({ program: PROGRAM, stylesheet: __DOCUMENT_CSS__ })
);
