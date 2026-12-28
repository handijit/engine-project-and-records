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
    "core.document.choices": "read",
    "core.document.choices.save": "write",
    "quantity.get": "read",
    "quantity.save": "write",
    "estimate.sheet": "read",
    "estimate.revisions": "read",
    "estimate.compare": "read",
    "estimate.materials": "read",
    "estimate.revise": "write",
    "estimate.reprice": "write",
    "contract.sheet": "read",
    "contract.terms": "read",
    "contract.status": "write",
    "contract.open": "write",
    "contract.applyDeductionTemplate": "write",
    "contract.saveCoefficients": "write",
    "contract.saveSchedule": "write",
    "contract.opening": "read",
    "contract.importPriorCumulatives": "write",
    "contract.removeOpening": "write",
    "measurement.context": "read",
    "measurement.submit": "write",
    "measurement.review": "write",
    "ledger.build": "read",
    "payment.next": "read",
    "payment.sheet": "read",
    "payment.refresh": "write",
    "payment.calculate": "write",
    "payment.approve": "write",
    "payment.approve.reverse": "write",
    // Keeps what was printed, as every print does: a read-only program prints too.
    "payment.petitionPrinted": "read",
    "payment.subCompare": "read",
    "payment.scheduleVariance": "read",
    "dashboard.today": "read",
    "dashboard.bar": "read",
    "dashboard.report.list": "read",
    "dashboard.report.get": "read",
    "dashboard.report.page": "read",
  });

/** The data channel main's attachment service keeps its records over, never a page. */
const ATTACHMENT_RECORDS_CHANNEL = "attachment-records";

/** Main's one channel for a measurement's sketches and photos: a method's name and its arguments. */
const ATTACHMENTS_CHANNEL = "attachments:call";

/** The engine's channels: the records', the shared operations and its own. */
const CONSTRUCTION_CHANNELS = engineChannels({
  records: [...RECORDS, ...SERVICE_RECORDS],
  operations: { ...ENGINE_KIT_OPERATIONS, ...CONSTRUCTION_OPERATIONS },
  internal: [
    ...ENGINE_KIT_INTERNAL_CHANNELS,
    ...CONSTRUCTION_OUTPUT_CHANNELS,
    ATTACHMENT_RECORDS_CHANNEL,
  ],
});

export {
  ATTACHMENT_RECORDS_CHANNEL,
  ATTACHMENTS_CHANNEL,
  CONSTRUCTION_CHANNELS,
  CONSTRUCTION_OPERATIONS,
  CONSTRUCTION_OUTPUT_CHANNELS,
};
