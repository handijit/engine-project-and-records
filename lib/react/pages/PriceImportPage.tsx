import { useNavigation } from "@handijitcom/app-kit/react";
import { ITEM } from "@handijitcom/engine-project-and-records";
import type { ReactElement } from "react";

import { ImportInto } from "../parts/import-into";
import type { Route } from "../routes";

/** "Listeyi içe al": a price list's items out of the institution's file, into that list. */
const PriceImportPage = ({
  list,
  onDone,
}: {
  readonly list: string;
  readonly onDone: () => void;
}): ReactElement => {
  const navigation = useNavigation<Route>();
  return (
    <ImportInto
      title="Listeyi içe al"
      record={ITEM}
      owner={{
        channel: "pricebook.price-list",
        id: list,
        field: "price_list",
        display: "title",
      }}
      introOf={(name) => `Pozlar “${name}” listesine yazılır.`}
      onDone={onDone}
      onWritten={() =>
        navigation.replace({ view: "items", tab: "items", list })
      }
      onCancel={() => navigation.replace({ view: "items", tab: "lists" })}
      testId="price-import"
    />
  );
};

export { PriceImportPage };
