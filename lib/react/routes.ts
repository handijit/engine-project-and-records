import type { SettingsSectionId } from "@handijitcom/app-kit/react";

type ItemsTab =
  "items" | "lists" | "new" | "indices" | "groups" | "units" | "sources";

type EstimatesTab = "draft" | "transferred" | "final" | "all";
type EstimateTab = "lines" | "materials" | "revisions" | "papers";

type ContractsTab =
  | "active"
  | "provisional_accepted"
  | "final_accepted"
  | "all"
  | "firms"
  | "templates";
type ContractTab =
  | "summary"
  | "lines"
  | "measurements"
  | "ledger"
  | "payments"
  | "schedule"
  | "subs";

type MeasurementsTab = "waiting" | "returned" | "approved" | "all";
type PaymentsTab =
  | "waiting"
  | "receivable"
  | "payable"
  | "approved"
  | "approved-sub"
  | "all"
  | "rules";
type PaymentTab =
  "summary" | "lines" | "escalation" | "deductions" | "objections" | "papers";

type MeasurementTab = "measures" | "files";

/** Every screen of the program: one route per screen, a record's page carries its id. */
type Route =
  | { readonly view: "today" }
  | {
      readonly view: "items";
      readonly tab?: ItemsTab;
      /** An item opened at once (from the search). */
      readonly item?: string;
      /** The items of one price list. */
      readonly list?: string;
    }
  | {
      readonly view: "price-import";
      /** The price list the file is read into. */
      readonly list: string;
    }
  | { readonly view: "estimates"; readonly tab?: EstimatesTab }
  | {
      readonly view: "estimate";
      readonly id: string;
      readonly tab?: EstimateTab;
      /** The items a new price list lacked, to be told once on the revision it made. */
      readonly missing?: readonly string[];
    }
  | {
      readonly view: "estimate-import";
      /** The estimate the file is read into. */
      readonly id: string;
    }
  | {
      readonly view: "take-off";
      /** The estimate's line that is measured. */
      readonly line: string;
    }
  | { readonly view: "contracts"; readonly tab?: ContractsTab }
  | {
      readonly view: "contract";
      readonly id: string;
      readonly tab?: ContractTab;
    }
  | {
      readonly view: "contract-new";
      /** The main contract a subcontract is opened under. */
      readonly parent?: string;
      /** The estimate its lines come from. */
      readonly estimate?: string;
    }
  | {
      readonly view: "contract-import";
      /** The contract the bid schedule is read into. */
      readonly id: string;
    }
  | {
      readonly view: "contract-opening";
      /** The contract whose earlier payments are written. */
      readonly id: string;
    }
  | { readonly view: "measurements"; readonly tab?: MeasurementsTab }
  | {
      readonly view: "measurement";
      readonly id: string;
      readonly tab?: MeasurementTab;
    }
  | { readonly view: "payments"; readonly tab?: PaymentsTab }
  | {
      readonly view: "payment";
      readonly id: string;
      readonly tab?: PaymentTab;
    }
  | { readonly view: "reports" }
  | { readonly view: "report"; readonly id: string }
  | { readonly view: "import" }
  | { readonly view: "settings"; readonly section?: SettingsSectionId };

const WRITE_VIEWS: ReadonlySet<Route["view"]> = new Set([
  "contract-import",
  "contract-new",
  "contract-opening",
  "estimate-import",
  "import",
  "price-import",
]);
/** The pages that are a form from the start: a read-only program opens none of them. */
const isWriteRoute = ({ view }: Route): boolean => WRITE_VIEWS.has(view);

/** What makes two routes one tab: a record's own page, and the measures of one line. */
const identityOf = (route: Route): string => {
  if (route.view === "take-off") return `${route.view}:${route.line}`;
  return "id" in route ? `${route.view}:${route.id}` : route.view;
};

export type {
  ContractsTab,
  ContractTab,
  EstimatesTab,
  EstimateTab,
  ItemsTab,
  MeasurementsTab,
  MeasurementTab,
  PaymentsTab,
  PaymentTab,
  Route,
};
export { identityOf, isWriteRoute };
