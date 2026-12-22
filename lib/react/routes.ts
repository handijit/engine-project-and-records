import type { SettingsSectionId } from "@handijitcom/app-kit/react";

type ItemsTab =
  "items" | "lists" | "new" | "indices" | "groups" | "units" | "sources";

type EstimatesTab = "draft" | "transferred" | "final" | "all";
type EstimateTab = "lines" | "materials" | "revisions" | "papers";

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
  | { readonly view: "reports" }
  | { readonly view: "report"; readonly id: string }
  | { readonly view: "import" }
  | { readonly view: "settings"; readonly section?: SettingsSectionId };

export type { EstimatesTab, EstimateTab, ItemsTab, Route };
