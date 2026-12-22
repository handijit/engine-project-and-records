import { attachmentOps } from "@handijitcom/domain-attachment";
import type { OperationTable } from "@handijitcom/engine-kit/sqlite";

import type { ConstructionWorld } from "../world";

/**
 * `attachments`: the records of the sketches and photos beside a measurement. Main's attachment
 * service keeps the files and asks for these over its own channel (`ATTACHMENT_RECORDS_CHANNEL`).
 */
const attachmentsModule = ({
  attachments,
  program,
}: ConstructionWorld): OperationTable =>
  program.isModuleOn("attachments")
    ? (attachmentOps(attachments) as OperationTable)
    : {};

export { attachmentsModule };
