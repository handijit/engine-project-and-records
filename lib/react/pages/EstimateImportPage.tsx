import { useNavigation } from "@handijitcom/app-kit/react";
import { ESTIMATE_LINE } from "@handijitcom/engine-project-and-records";
import type { ReactElement } from "react";

import { ImportInto } from "../parts/import-into";
import type { Route } from "../routes";

/** "Dosyadan al": an estimate's items and quantities out of a spreadsheet. */
const EstimateImportPage = ({
  id,
  onDone,
}: {
  readonly id: string;
  readonly onDone: () => void;
}): ReactElement => {
  const navigation = useNavigation<Route>();
  const back = (): void => navigation.replace({ view: "estimate", id });
  return (
    <ImportInto
      title="Keşfi dosyadan al"
      record={ESTIMATE_LINE}
      owner={{
        channel: "estimate.estimate",
        id,
        field: "estimate",
        display: "reference",
      }}
      omitted={["item"]}
      introOf={(name) =>
        `Pozlar ${name} keşfine yazılır. Dosyada iş grubu, poz no ve miktar sütunları olmalı; fiyat keşfin listesinden gelir.`
      }
      onDone={onDone}
      onWritten={back}
      onCancel={back}
      testId="estimate-import"
    />
  );
};

export { EstimateImportPage };
