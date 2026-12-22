import type { RecordServiceRow } from "@handijitcom/engine-kit";
import {
  constructionError,
  CONTRACT,
} from "@handijitcom/engine-project-and-records";
import type { ContractValue } from "@handijitcom/engine-project-and-records";

import type { ConstructionWorld } from "./world";

type World = Pick<ConstructionWorld, "data" | "record">;

/** A contract as its record reads it. */
type Contract = RecordServiceRow &
  ContractValue & {
    readonly name: string;
    readonly role: "main" | "subcontract";
    readonly parent: string | null;
    readonly signed_on: string;
    readonly due_on: string | null;
    readonly status: string;
    readonly advance_amount: number;
    readonly advance_recovery_rate: number | null;
    readonly price_escalation: boolean;
  };

const needContract = ({ record }: World, id: string): Contract => {
  const row = record(CONTRACT.id).get(id);
  if (row === null)
    throw constructionError("NOT_FOUND", "Sözleşme bulunamadı.");
  return row as Contract;
};

/** The contract while its job goes on: a closed one's works and terms stay as they are. */
const needOpen = (world: World, id: string): Contract => {
  const contract = needContract(world, id);
  if (contract.status === "final_accepted" || contract.status === "terminated")
    throw constructionError(
      "WRONG_STATUS",
      "Kesin kabulü yapılmış ya da feshedilmiş sözleşme değiştirilemez."
    );
  return contract;
};

/** Whether an approved payment of the contract is there. */
const isPaid = (
  { data: { db } }: Pick<ConstructionWorld, "data">,
  contract: string
): boolean =>
  db
    .prepare(
      `SELECT 1 FROM construction_payment
        WHERE contract_id = ? AND status = 'approved' AND deleted_at IS NULL`
    )
    .get(contract) !== undefined;

export type { Contract };
export { isPaid, needContract, needOpen };
