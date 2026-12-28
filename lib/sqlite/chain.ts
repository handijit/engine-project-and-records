import { DOC_TEMPLATE_MODULE } from "@handijitcom/doc-template/sqlite";
import { ATTACHMENT_MODULE } from "@handijitcom/domain-attachment/sqlite";
import { PARTY_MODULE } from "@handijitcom/domain-party/sqlite";
import { defineEngineModule } from "@handijitcom/engine-kit/sqlite";
import type {
  EngineModule,
  EngineModuleSpec,
} from "@handijitcom/engine-kit/sqlite";
import { REPORT_MODULE } from "@handijitcom/report/sqlite";

import {
  ENGINE,
  CONSTRUCTION_SCHEMA_V1_SQL,
  CONSTRUCTION_SCHEMA_V2_SQL,
  CONSTRUCTION_SCHEMA_V3_SQL,
  CONSTRUCTION_SCHEMA_V4_SQL,
  CONSTRUCTION_TABLES,
} from "./schema";

/** The packages' tables, in the engine document's order (section 3.3). */
const PACKAGE_MODULES: readonly EngineModuleSpec[] = [
  REPORT_MODULE,
  DOC_TEMPLATE_MODULE,
  PARTY_MODULE,
  ATTACHMENT_MODULE,
];

/** The engine's own module. */
const CONSTRUCTION_MODULE: EngineModule = defineEngineModule({
  name: ENGINE.name,
  layer: "engine",
  tables: CONSTRUCTION_TABLES,
  steps: [
    CONSTRUCTION_SCHEMA_V1_SQL,
    CONSTRUCTION_SCHEMA_V2_SQL,
    CONSTRUCTION_SCHEMA_V3_SQL,
    CONSTRUCTION_SCHEMA_V4_SQL,
  ],
});

/** The migration chain (engine document section 3.3): it only ever grows. */
const CONSTRUCTION_MIGRATION_CHAIN: readonly EngineModule[] = Object.freeze([
  ...PACKAGE_MODULES.map((module) => defineEngineModule(module)),
  CONSTRUCTION_MODULE,
]);

export { CONSTRUCTION_MIGRATION_CHAIN, CONSTRUCTION_MODULE };
