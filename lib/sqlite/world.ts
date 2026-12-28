import type { DataContext } from "@handijitcom/data/sqlite";
import type { Outputs } from "@handijitcom/doc-template/sqlite";
import {
  createDocTemplateStore,
  createOutputs,
} from "@handijitcom/doc-template/sqlite";
import { createAttachmentStore } from "@handijitcom/domain-attachment/sqlite";
import type { AttachmentStore } from "@handijitcom/domain-attachment/sqlite";
import type { PartyStore } from "@handijitcom/domain-party/sqlite";
import {
  BANK_ACCOUNTS_SETTING,
  serviceRecordOps,
} from "@handijitcom/engine-kit";
import type {
  FieldMap,
  RecordDefinition,
  RecordService,
} from "@handijitcom/engine-kit";
import type { ConstructionProgramDefinition } from "@handijitcom/engine-project-and-records";
import { SETTING_DEFAULTS } from "@handijitcom/engine-project-and-records";
import {
  companyLetterhead,
  createCompanyClock,
  createSettingStore,
} from "@handijitcom/engine-kit/sqlite";
import type {
  CompanyClock,
  EngineWorld,
  OperationTable,
  OperationWorld,
  SettingStore,
} from "@handijitcom/engine-kit/sqlite";

import { createParty } from "./party";
import { createQuantities } from "./quantity";
import type { Quantities } from "./quantity";
import { SETTING_TABLE } from "./schema";

/** What a world is made with. */
type WorldOptions = {
  readonly program: ConstructionProgramDefinition;
  /** The documents' stylesheet (`readDocumentCss()`). */
  readonly stylesheet: string;
  /** What the write lock lets through (`createWriteLock`). */
  readonly reopening: Set<string>;
};

/** One open file's services (`createWorld`). */
type ConstructionWorld = EngineWorld & {
  readonly program: ConstructionProgramDefinition;
  readonly data: DataContext;
  readonly operations: OperationWorld;
  readonly clock: CompanyClock;
  readonly settings: SettingStore;
  readonly outputs: Outputs;
  /** The cards, their accounts and the ledger. */
  readonly party: PartyStore;
  /** The records of the sketches and photos beside a measurement; main keeps the files. */
  readonly attachments: AttachmentStore;
  /** The take-offs of the records measured line by line. */
  readonly quantities: Quantities;
  /** Lets an approved payment be written while `work` takes its approval back. */
  readonly reopen: <T>(payment: string, work: () => T) => T;
  /**
   * A record's channels over the service that keeps it, known from then on to the records that
   * refer to it.
   */
  readonly bridge: <F extends FieldMap>(
    definition: RecordDefinition<F>,
    service: RecordService
  ) => OperationTable;
  /** The service of a record a module bridged. */
  readonly record: (id: string) => RecordService;
};

/**
 * One open file's services, made once and handed to every module: engine-kit's world, the
 * company's clock, the settings and the outputs. A module adds the domain services it owns.
 */
const createWorld = (
  engine: EngineWorld,
  { program, reopening, stylesheet }: WorldOptions
): ConstructionWorld => {
  const { context, undo } = engine;
  const { data, transaction } = context;
  const attachments = createAttachmentStore(data);
  const records = new Map<string, RecordService>();
  const operations: OperationWorld = {
    isModuleOn: program.isModuleOn,
    track: undo.track,
    transaction,
  };
  const settings = createSettingStore(data, {
    table: SETTING_TABLE,
    defaults: { ...SETTING_DEFAULTS, [BANK_ACCOUNTS_SETTING]: [] },
  });
  return {
    ...engine,
    program,
    data,
    operations,
    clock: createCompanyClock(data),
    settings,
    outputs: createOutputs({
      data,
      store: createDocTemplateStore(data),
      company: () => companyLetterhead(data, settings),
      stylesheet,
    }),
    party: createParty(data, context.events, attachments),
    attachments,
    quantities: createQuantities(data),
    reopen: (payment, work) => {
      reopening.add(payment);
      try {
        return work();
      } finally {
        reopening.delete(payment);
      }
    },
    bridge: (definition, service) => {
      records.set(definition.id, service);
      return serviceRecordOps(definition, service, {
        track: undo.track,
        isModuleOn: program.isModuleOn,
        text: program.text,
        transaction,
        batches: engine.serviceImports,
        refs: (record) => records.get(record),
      });
    },
    record: (id) => records.get(id) as RecordService,
  };
};

export type { ConstructionWorld, WorldOptions };
export { createWorld };
