import { useNavigation } from "@handijitcom/app-kit/react";
import { CONTRACT_LINE } from "@handijitcom/engine-project-and-records";
import type { ReactElement } from "react";

import { ImportInto } from "../parts/import-into";
import type { Route } from "../routes";

/** The bid schedule's file read into a contract's lines. */
const ContractImportPage = ({
  id,
  onDone,
}: {
  readonly id: string;
  readonly onDone: () => void;
}): ReactElement => {
  const navigation = useNavigation<Route>();
  const back = (): void =>
    navigation.replace({ view: "contract", id, tab: "lines" });
  return (
    <ImportInto
      title="Teklif cetvelini içe al"
      record={CONTRACT_LINE}
      owner={{
        channel: "contract.contract",
        id,
        field: "contract",
        display: "code",
      }}
      introOf={(code) => `Kalemler ${code} sözleşmesine yazılır.`}
      onDone={onDone}
      onWritten={back}
      onCancel={back}
      testId="contract-import"
    />
  );
};

export { ContractImportPage };
