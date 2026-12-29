import type { ProgramBar } from "@handijitcom/app-kit/program-react";
import type { BarFigure } from "@handijitcom/engine-project-and-records";

import type { Route } from "./routes";

/** The figures under every screen, each of the list it opens (`dashboard.bar`). */
const BAR: ProgramBar<Route> = {
  items: [
    {
      id: "running",
      label: "Süren iş",
      kind: "count",
      open: { view: "contracts", tab: "active" },
    },
    {
      id: "waiting",
      label: "Onay bekleyen",
      kind: "count",
      open: { view: "payments", tab: "waiting" },
    },
    {
      id: "left",
      label: "Alacak",
      kind: "money",
      open: { view: "payments", tab: "approved" },
    },
    {
      id: "subLeft",
      label: "Borç",
      kind: "money",
      open: { view: "payments", tab: "approved-sub" },
    },
  ],
  read: (run) => run<Readonly<Record<BarFigure, number>>>("dashboard.bar"),
};

export { BAR };
