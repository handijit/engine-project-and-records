// The host's data process (Electron's utility process).
import { serveDataProcess } from "@handijitcom/data/electron";
import {
  CONSTRUCTION_SAMPLE,
  createConstructionDataHost,
} from "@handijitcom/engine-project-and-records/sqlite";

import { PROGRAM } from "../../program";

declare const __DOCUMENT_CSS__: string;

serveDataProcess(
  process.parentPort,
  createConstructionDataHost({
    program: PROGRAM,
    stylesheet: __DOCUMENT_CSS__,
    sector: { sample: CONSTRUCTION_SAMPLE },
  })
);
