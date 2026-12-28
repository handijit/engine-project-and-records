import type { DataHost } from "@handijitcom/data/node";
import type { ConstructionProgramDefinition } from "@handijitcom/engine-project-and-records";
import { RECORDS } from "@handijitcom/engine-project-and-records";
import { createEngineDataHost } from "@handijitcom/engine-kit/sqlite";
import type {
  EngineModule,
  OperationTable,
  SampleScript,
} from "@handijitcom/engine-kit/sqlite";

import { CONSTRUCTION_MIGRATION_CHAIN } from "./chain";
import { attachmentsModule } from "./modules/attachments";
import { contractModule } from "./modules/contract";
import { coreModule } from "./modules/core";
import { dashboardModule } from "./modules/dashboard";
import { estimateModule } from "./modules/estimate";
import { ledgerModule } from "./modules/ledger";
import { measurementModule } from "./modules/measurement";
import { partyModule } from "./modules/party";
import { paymentModule } from "./modules/payment";
import { pricebookModule } from "./modules/pricebook";
import { quantityModule } from "./modules/quantity";
import { sampleModule } from "./modules/sample";
import { shellModule } from "./modules/shell";
import { transferModule } from "./modules/transfer";
import { ENGINE } from "./schema";
import { createWorld } from "./world";
import type { ConstructionWorld } from "./world";
import { createWriteLock } from "./write-lock";
import type { RowLocks } from "./write-lock";

type ConstructionDataHostOptions = {
  readonly program: ConstructionProgramDefinition;
  /** The documents' stylesheet (`readDocumentCss()` of `@handijitcom/print/node`). */
  readonly stylesheet: string;
  /** The sector's data part: its `paket_` tables, its operations and its sample. */
  readonly sector?: {
    readonly modules?: readonly EngineModule[];
    readonly operations?: (world: ConstructionWorld) => OperationTable;
    readonly sample?: SampleScript;
    /** The rows of its own tables that may not change any more. */
    readonly locks?: RowLocks;
  };
  /** The clock in milliseconds; default `Date.now()`. */
  readonly now?: () => number;
};

const NO_SAMPLE: SampleScript = () => undefined;

/** The data process's host of a program on the engine, over `data.sqlite`. */
const createConstructionDataHost = ({
  program,
  stylesheet,
  sector = {},
  now,
}: ConstructionDataHostOptions): DataHost => {
  const reopening = new Set<string>();
  return createEngineDataHost({
    engine: ENGINE,
    databaseFile: "data.sqlite",
    modules: CONSTRUCTION_MIGRATION_CHAIN,
    records: RECORDS,
    isModuleOn: program.isModuleOn,
    text: program.text,
    beforeWrite: (db) => createWriteLock(db, sector.locks ?? {}, reopening),
    ...(now === undefined ? {} : { now }),
    ...(sector.modules === undefined
      ? {}
      : { sector: { modules: sector.modules } }),
    operations: (engine) => {
      const world = createWorld(engine, { program, stylesheet, reopening });
      const operations = {
        ...coreModule(world),
        ...shellModule(world),
        ...dashboardModule(world),
        ...pricebookModule(world),
        ...quantityModule(world),
        ...estimateModule(world),
        ...partyModule(world),
        ...contractModule(world),
        ...attachmentsModule(world),
        ...measurementModule(world),
        ...ledgerModule(world),
        ...paymentModule(world),
        ...transferModule(world),
        ...sampleModule(world, sector.sample ?? NO_SAMPLE),
        ...sector.operations?.(world),
      };
      world.outputs.install();
      return operations;
    },
  });
};

export type { ConstructionDataHostOptions };
export { createConstructionDataHost };
