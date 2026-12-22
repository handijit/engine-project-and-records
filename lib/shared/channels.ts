import {
  ENGINE_KIT_INTERNAL_CHANNELS,
  ENGINE_KIT_OPERATIONS,
  engineChannels,
} from "@handijitcom/engine-kit";
import type { ChannelAccess } from "@handijitcom/engine-kit";

import { RECORDS, SERVICE_RECORDS } from "./records";

/** The outputs main asks the data process for, never a page. */
const CONSTRUCTION_OUTPUT_CHANNELS = Object.freeze([
  "outputs.render",
  "outputs.merge",
  "outputs.excel",
] as const);

/** The hand-written operations (engine document section 5.2), each with its access. */
const CONSTRUCTION_OPERATIONS: Readonly<Record<string, ChannelAccess>> =
  Object.freeze({
    "shell.day.start": "write",
    "quantity.get": "read",
    "quantity.save": "write",
    "estimate.sheet": "read",
    "estimate.revisions": "read",
    "estimate.compare": "read",
    "estimate.materials": "read",
    "estimate.revise": "write",
    "estimate.reprice": "write",
    "estimate.toContract": "write",
    "contract.sheet": "read",
    "contract.terms": "read",
    "contract.status": "write",
    "contract.applyDeductionTemplate": "write",
    "contract.confirmDeductions": "write",
    "contract.saveCoefficients": "write",
    "contract.saveSchedule": "write",
    "contract.opening": "read",
    "contract.importPriorCumulatives": "write",
    "contract.removeOpening": "write",
    "dashboard.report.list": "read",
    "dashboard.report.get": "read",
    "dashboard.report.page": "read",
  });

/** The engine's channels: the records', the shared operations and its own. */
const CONSTRUCTION_CHANNELS = engineChannels({
  records: [...RECORDS, ...SERVICE_RECORDS],
  operations: { ...ENGINE_KIT_OPERATIONS, ...CONSTRUCTION_OPERATIONS },
  internal: [...ENGINE_KIT_INTERNAL_CHANNELS, ...CONSTRUCTION_OUTPUT_CHANNELS],
});

export {
  CONSTRUCTION_CHANNELS,
  CONSTRUCTION_OPERATIONS,
  CONSTRUCTION_OUTPUT_CHANNELS,
};
