import type { ProgramBridge } from "@handijitcom/app-kit";
import {
  createHelpScreenOf,
  DayStart,
  EngineProvider,
  FirstStart,
  ImportPage,
  ProgramFrame,
  ProgramSearch,
} from "@handijitcom/app-kit/program-react";
import type { ProgramFrameProps } from "@handijitcom/app-kit/program-react";
import { ALL_RECORDS } from "@handijitcom/engine-project-and-records";
import type { ConstructionProgramDefinition } from "@handijitcom/engine-project-and-records";
import { useMemo, useState } from "react";
import type { FC, ReactNode } from "react";

import { HELP } from "./help";
import { MENU, SETTINGS_ITEM } from "./menu";
import { ContractImportPage } from "./pages/ContractImportPage";
import { ContractNewPage } from "./pages/ContractNewPage";
import { ContractPage } from "./pages/ContractPage";
import { ContractsPage } from "./pages/ContractsPage";
import { EstimateImportPage } from "./pages/EstimateImportPage";
import { EstimatePage } from "./pages/EstimatePage";
import { EstimatesPage } from "./pages/EstimatesPage";
import { ItemsPage } from "./pages/ItemsPage";
import { OpeningPage } from "./pages/OpeningPage";
import { PriceImportPage } from "./pages/PriceImportPage";
import { ReportDetailScreen, ReportsScreen } from "./pages/ReportsScreen";
import { SettingsScreen } from "./pages/SettingsScreen";
import { TakeOffPage } from "./pages/TakeOffPage";
import { TodayPage } from "./pages/TodayPage";
import type { Route } from "./routes";
import { TOURS } from "./tours";

type ConstructionProgramProps = {
  readonly program: ConstructionProgramDefinition;
  /** The page's `window.desktop` as a client (`createClient()` of electron/renderer). */
  readonly bridge: ProgramBridge;
};

/** A whole program on the engine: app-kit's frame with the program's menu and screens. */
const ConstructionProgram: FC<ConstructionProgramProps> = ({
  program,
  bridge,
}) => {
  const glyph = program.glyph as ProgramFrameProps<Route>["glyph"];
  // An import may be taken back from its message while another screen is open: that screen is
  // then drawn again and reads what is left.
  const [imports, setImports] = useState(0);
  const items = useMemo(
    () => program.menu.map((id) => ({ id, ...MENU[id] })),
    [program]
  );
  const helpScreenOf = useMemo(
    () => createHelpScreenOf([...items, SETTINGS_ITEM]),
    [items]
  );
  const screenOf = (route: Route): ReactNode => {
    switch (route.view) {
      case "today":
        return <TodayPage key={imports} />;
      case "items":
        return (
          <ItemsPage
            key={imports}
            {...(route.tab === undefined ? {} : { tab: route.tab })}
            {...(route.item === undefined ? {} : { item: route.item })}
            {...(route.list === undefined ? {} : { list: route.list })}
          />
        );
      case "price-import":
        return (
          <PriceImportPage
            list={route.list}
            onDone={() => setImports((count) => count + 1)}
          />
        );
      case "estimates":
        return (
          <EstimatesPage
            key={imports}
            {...(route.tab === undefined ? {} : { tab: route.tab })}
          />
        );
      case "estimate":
        return (
          <EstimatePage
            key={`${route.id}-${String(imports)}`}
            id={route.id}
            {...(route.tab === undefined ? {} : { tab: route.tab })}
            {...(route.missing === undefined ? {} : { missing: route.missing })}
          />
        );
      case "estimate-import":
        return (
          <EstimateImportPage
            id={route.id}
            onDone={() => setImports((count) => count + 1)}
          />
        );
      case "take-off":
        return <TakeOffPage key={route.line} line={route.line} />;
      case "contracts":
        return (
          <ContractsPage
            key={imports}
            {...(route.tab === undefined ? {} : { tab: route.tab })}
          />
        );
      case "contract":
        return (
          <ContractPage
            key={`${route.id}-${String(imports)}`}
            id={route.id}
            {...(route.tab === undefined ? {} : { tab: route.tab })}
          />
        );
      case "contract-new":
        return (
          <ContractNewPage
            key={`${route.parent ?? ""}-${route.estimate ?? ""}`}
            {...(route.parent === undefined ? {} : { parent: route.parent })}
            {...(route.estimate === undefined
              ? {}
              : { estimate: route.estimate })}
          />
        );
      case "contract-import":
        return (
          <ContractImportPage
            id={route.id}
            onDone={() => setImports((count) => count + 1)}
          />
        );
      case "contract-opening":
        return <OpeningPage key={route.id} id={route.id} />;
      case "reports":
        return <ReportsScreen />;
      case "report":
        return <ReportDetailScreen key={route.id} id={route.id} />;
      case "import":
        return <ImportPage onDone={() => setImports((count) => count + 1)} />;
      case "settings":
        // Not keyed by the section: a screen drawn anew would lose its unsaved fields.
        return (
          <SettingsScreen
            bridge={bridge}
            {...(route.section === undefined ? {} : { section: route.section })}
          />
        );
    }
  };
  return (
    <ProgramFrame<Route>
      name={program.name}
      glyph={glyph}
      bridge={bridge}
      initial={{ view: "today" }}
      items={items}
      settings={SETTINGS_ITEM}
      search={
        <ProgramSearch<Route>
          placeholder="Sözleşme, keşif ya da poz ara"
          routeOf={({ id, kind }) =>
            kind === "item"
              ? { view: "items", item: String(id) }
              : {
                  view: kind === "contract" ? "contract" : "estimate",
                  id: String(id),
                }
          }
          kindLabels={{
            contract: "Sözleşme",
            item: "Poz",
            estimate: "Keşif",
          }}
        />
      }
      help={HELP}
      tours={TOURS}
      helpScreenOf={helpScreenOf}
      firstRun={(done) => (
        <FirstStart
          name={program.name}
          glyph={glyph}
          objects="pozlar, fiyatlar ve bir keşif"
          done={done}
        />
      )}
    >
      {(route) => (
        <EngineProvider
          profile={program}
          terms={program.lookup}
          records={ALL_RECORDS}
        >
          <DayStart channel="shell.day.start">{screenOf(route)}</DayStart>
        </EngineProvider>
      )}
    </ProgramFrame>
  );
};

export type { ConstructionProgramProps };
export { ConstructionProgram };
