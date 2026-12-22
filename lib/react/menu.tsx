import type { MenuItemId } from "@handijitcom/engine-project-and-records";
import type { ReactNode } from "react";
import {
  BarChart,
  Briefcase,
  Calculator,
  CashStack,
  Gear,
  House,
  Rulers,
  Tags,
} from "react-bootstrap-icons";

import type { Route } from "./routes";

type MenuItem = {
  readonly label: string;
  readonly route: Route;
  /** The other screens the item is current on (a record's page under its list). */
  readonly matches?: readonly Route["view"][];
  readonly icon: ReactNode;
};

/** Every item of the sidebar; the program's menu names those it has, in its order. */
const MENU: Readonly<Record<MenuItemId, MenuItem>> = {
  today: { label: "Bugün", route: { view: "today" }, icon: <House /> },
  contracts: {
    label: "Sözleşmeler",
    route: { view: "contracts" },
    matches: [
      "contract",
      "contract-new",
      "contract-import",
      "contract-opening",
    ],
    icon: <Briefcase />,
  },
  measurements: {
    label: "Ataşmanlar",
    route: { view: "measurements" },
    matches: ["measurement"],
    icon: <Rulers />,
  },
  payments: {
    label: "Hakedişler",
    route: { view: "payments" },
    matches: ["payment"],
    icon: <CashStack />,
  },
  estimates: {
    label: "Keşifler",
    route: { view: "estimates" },
    matches: ["estimate", "estimate-import", "take-off"],
    icon: <Calculator />,
  },
  items: {
    label: "Poz ve fiyatlar",
    route: { view: "items" },
    matches: ["price-import"],
    icon: <Tags />,
  },
  reports: {
    label: "Raporlar",
    route: { view: "reports" },
    matches: ["report"],
    icon: <BarChart />,
  },
};

const SETTINGS_ITEM = {
  id: "settings",
  route: { view: "settings" } as Route,
  matches: ["import"] as const,
  icon: <Gear />,
};

export { MENU, SETTINGS_ITEM };
