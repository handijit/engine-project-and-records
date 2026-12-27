import { contactRecordService } from "@handijitcom/domain-party/sqlite";
import type { OperationTable } from "@handijitcom/engine-kit/sqlite";
import {
  constructionError,
  FIRM,
} from "@handijitcom/engine-project-and-records";

import type { ConstructionWorld } from "../world";

/** `party`: the firms a contract is made with. */
const partyModule = ({
  bridge,
  clock,
  data,
  party,
}: ConstructionWorld): OperationTable =>
  bridge(
    FIRM,
    contactRecordService(party, {
      context: data,
      today: clock.today,
      keyedBy: "account",
      kinds: {
        administration: {
          kind: "customer",
          entity: "company",
          roles: ["administration"],
        },
        employer: { kind: "customer", entity: "company", roles: ["employer"] },
        contractor: {
          kind: "supplier",
          entity: "company",
          roles: ["contractor"],
        },
        subcontractor: {
          kind: "supplier",
          entity: "company",
          roles: ["subcontractor"],
        },
      },
      extension: {
        from: "",
        select: `(SELECT COUNT(*) FROM construction_contract k
          WHERE (k.employer_id = a.id OR k.contractor_id = a.id) AND k.deleted_at IS NULL)
          AS contract_count`,
        remove: ({ accountId }) => {
          if (
            data.db
              .prepare(
                `SELECT 1 FROM construction_contract
                  WHERE (employer_id = ? OR contractor_id = ?) AND deleted_at IS NULL`
              )
              .get(accountId, accountId) !== undefined
          )
            throw constructionError(
              "CONFLICT",
              "Bu firmanın sözleşmesi var; silinemez."
            );
        },
      },
    })
  );

export { partyModule };
