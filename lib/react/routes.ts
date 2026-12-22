import type { SettingsSectionId } from "@handijitcom/app-kit/react";

type ItemsTab =
  "items" | "lists" | "new" | "indices" | "groups" | "units" | "sources";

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
  | { readonly view: "reports" }
  | { readonly view: "report"; readonly id: string }
  | { readonly view: "import" }
  | { readonly view: "settings"; readonly section?: SettingsSectionId };

export type { ItemsTab, Route };
