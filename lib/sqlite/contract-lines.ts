import { uniqueKey } from "@handijitcom/data";
import { createStore } from "@handijitcom/data/sqlite";
import type { RecordService, RecordServiceRow } from "@handijitcom/engine-kit";
import { tableRecord } from "@handijitcom/engine-kit/sqlite";
import {
  constructionError,
  isShared,
  lineTotal,
  sharesOf,
} from "@handijitcom/engine-project-and-records";
import type {
  ContractLine,
  EstimateSheet,
} from "@handijitcom/engine-project-and-records";

import { needContract, needOpen } from "./contract";
import type { Contract } from "./contract";
import { CONSTRUCTION_TABLE } from "./schema";
import { isTaken, lastGroup, listWord, nextNumber } from "./words";
import type { ConstructionWorld } from "./world";

type ContractLineRow = Omit<ContractLine, "is_addition"> & {
  readonly is_addition: number;
};

const CONTRACT_LINES = `SELECT id, version, group_name, code, description, unit, contract_qty,
  unit_price, weight, amount, is_addition FROM construction_contract_line
  WHERE contract_id = ?1 AND (?2 IS NULL OR id = ?2) AND deleted_at IS NULL
  ORDER BY is_addition, sort_order, id`;

/** A contract's lines in their order, or `only` one of them. */
const contractLines = (
  { data: { db } }: Pick<ConstructionWorld, "data">,
  contract: string,
  only: string | null = null
): readonly ContractLine[] =>
  (db.prepare(CONTRACT_LINES).all(contract, only) as ContractLineRow[]).map(
    (row) => ({ ...row, is_addition: row.is_addition === 1 })
  );

type Known = {
  readonly id: string;
  readonly description: string;
  readonly unit: string;
};

/** The same work in the contract a subcontract is a part of: its group's, else the only one. */
const parentLine = (
  { data: { db } }: ConstructionWorld,
  { parent }: Pick<Contract, "parent">,
  code_key: string,
  group: string
): Known | undefined => {
  const found = db
    .prepare(
      `SELECT id, description, unit, group_name FROM construction_contract_line
        WHERE contract_id = ? AND code_key = ? AND deleted_at IS NULL
        ORDER BY group_name = ? DESC, is_addition`
    )
    .all(parent, code_key, group) as (Known & { group_name: string })[];
  const [first] = found;
  return first?.group_name === group || found.length === 1 ? first : undefined;
};

/** A work of the price book by its number, the newest list's first. */
const listed = (
  { data: { db } }: ConstructionWorld,
  code_key: string
): Known | undefined =>
  db
    .prepare(
      `SELECT i.id AS id, i.description AS description, i.unit AS unit
        FROM construction_item i LEFT JOIN construction_price_list p ON p.id = i.price_list_id
        WHERE i.code_key = ? AND i.kind = 'item' AND i.deleted_at IS NULL
          AND p.deleted_at IS NULL
        ORDER BY i.price_list_id IS NULL DESC, p.year DESC LIMIT 1`
    )
    .get(code_key) as Known | undefined;

const nextOrder = (
  { data: { db } }: ConstructionWorld,
  contract: string
): number =>
  (
    db
      .prepare(
        `SELECT IFNULL(MAX(sort_order), -1) + 1 AS next FROM construction_contract_line
          WHERE contract_id = ?`
      )
      .get(contract) as { next: number }
  ).next;

/**
 * The number a line without one gets. A subcontract's line is its main contract's of the same
 * number, so the number is new to both.
 */
const nextCode = (
  { data: { db } }: ConstructionWorld,
  { id, parent }: Pick<Contract, "id" | "parent">
): string =>
  nextNumber(
    db
      .prepare(
        `SELECT l.code AS code FROM construction_contract_line l
          JOIN construction_contract k ON k.id = l.contract_id AND k.deleted_at IS NULL
          WHERE (k.id IN (?1, ?2) OR k.parent_contract_id = ?1) AND l.deleted_at IS NULL`
      )
      .all(id, parent) as { code: string }[]
  );

/** Whether an approved payment has the line: from then on its price and its share stay. */
const isLinePaid = (
  { data: { db } }: ConstructionWorld,
  line: string
): boolean =>
  db
    .prepare(
      `SELECT 1 FROM construction_payment_line l
        JOIN construction_payment p ON p.id = l.payment_id AND p.deleted_at IS NULL
        WHERE l.contract_line_id = ? AND l.deleted_at IS NULL AND p.status = 'approved'`
    )
    .get(line) !== undefined;

/** Whether something was measured of the line: in its own contract, or given to the subcontract. */
const isMeasured = (
  { data: { db } }: ConstructionWorld,
  { contract, id, parent_line }: RecordServiceRow
): boolean =>
  db
    .prepare(
      `SELECT 1 FROM construction_measurement WHERE deleted_at IS NULL
        AND (contract_line_id = ? OR (subcontract_id = ? AND contract_line_id = ?))`
    )
    .get(id, contract as string, parent_line as string | null) !== undefined;

const contractLineRecord = (world: ConstructionWorld): RecordService => {
  const { data } = world;
  const service = tableRecord(data, {
    table: CONSTRUCTION_TABLE.contract_line,
    select: `t.contract_id AS contract, t.group_name AS group_name, t.code AS code,
      t.description AS description, t.unit AS unit, t.contract_qty AS contract_qty,
      t.unit_price AS unit_price, t.weight AS weight, t.is_addition AS is_addition,
      t.amount AS amount, t.sort_order AS sort_order, t.item_id AS item_id,
      t.parent_line_id AS parent_line`,
    joins:
      "JOIN construction_contract k ON k.id = t.contract_id AND k.deleted_at IS NULL",
    booleans: ["is_addition"],
    sorts: { code: "t.code_key" },
    name: "t.is_addition, t.sort_order",
    filters: { contract: "t.contract_id" },
    write: ({ value, previous }) => {
      const contract = needOpen(world, value("contract") as string);
      if (previous !== null && previous["contract"] !== contract.id)
        throw constructionError(
          "INVALID",
          "Kalem başka bir sözleşmeye taşınamaz.",
          "contract"
        );
      const code =
        (value("code") as string | null) ?? nextCode(world, contract);
      const code_key = uniqueKey(code);
      const group_name = listWord(
        data,
        "work_group",
        (value("group_name") as string | null) ??
          lastGroup(
            data,
            "construction_contract_line",
            "contract_id",
            contract.id
          )
      );
      const is_addition = value("is_addition") === true;
      if (
        isTaken(
          data,
          "construction_contract_line",
          `contract_id = ? AND group_name = ? AND code_key = ?
            AND is_addition = ${is_addition ? "1" : "0"}`,
          [contract.id, group_name, code_key],
          previous?.id
        )
      )
        throw constructionError(
          "CONFLICT",
          "Bu kalem bu iş grubunda var.",
          "code"
        );
      const above =
        contract.parent === null
          ? undefined
          : parentLine(world, contract, code_key, group_name);
      const text = (field: "description" | "unit"): string =>
        (value(field) as string | null) ??
        above?.[field] ??
        listed(world, code_key)?.[field] ??
        "";
      const description = text("description");
      if (description === "")
        throw constructionError("INVALID", "Tanımı yazın.", "description");
      const unit = text("unit");
      const values = {
        is_addition,
        contract_qty: (value("contract_qty") as number | null) ?? 0,
        unit_price: (value("unit_price") as number | null) ?? 0,
        weight: (value("weight") as number | null) ?? 0,
      };
      const shared = isShared(contract, values);
      if (unit === "" && !shared)
        throw constructionError("INVALID", "Birimi yazın.", "unit");
      if (
        previous !== null &&
        (["code", "unit_price", "weight", "is_addition", "unit"] as const).some(
          (field) =>
            previous[field] !==
            { ...values, code, unit: unit === "" ? "%" : unit }[field]
        ) &&
        isLinePaid(world, previous.id)
      )
        throw constructionError(
          "CONFLICT",
          "Bu kalem onaylı hakedişte var; yalnız miktarı ve tanımı değişir."
        );
      if (
        previous !== null &&
        (previous["code"] !== code ||
          previous["is_addition"] !== is_addition ||
          // A subcontract's line is known to the main contract's by its group too.
          (contract.parent !== null &&
            previous["group_name"] !== group_name)) &&
        isMeasured(world, previous)
      )
        throw constructionError(
          "CONFLICT",
          "Bu kalemin ataşmanı var; poz numarası, iş grubu ve iş artışı olması değişmez."
        );
      return {
        contract_id: contract.id,
        item_id: previous?.["item_id"] ?? null,
        group_name,
        code,
        code_key,
        description,
        // A lump sum's group is made in percents.
        unit: unit === "" ? "%" : listWord(data, "unit", unit),
        ...values,
        is_addition: is_addition ? 1 : 0,
        amount: lineTotal(contract, values),
        parent_line_id: above?.id ?? null,
        sort_order: previous?.["sort_order"] ?? nextOrder(world, contract.id),
      };
    },
    canRemove: (row) => {
      const { contract, id } = row;
      needOpen(world, contract as string);
      if (isMeasured(world, row))
        throw constructionError(
          "CONFLICT",
          "Bu kalemin ataşmanı var; silinemez."
        );
      if (
        data.db
          .prepare(
            `SELECT 1 FROM construction_payment_line l
              JOIN construction_payment p ON p.id = l.payment_id AND p.deleted_at IS NULL
              WHERE l.contract_line_id = ? AND l.deleted_at IS NULL`
          )
          .get(id) !== undefined
      )
        throw constructionError(
          "CONFLICT",
          "Bu kalem bir hakedişte var; silinemez."
        );
      if (
        data.db
          .prepare(
            `SELECT 1 FROM construction_contract_line l
              JOIN construction_contract k ON k.id = l.contract_id AND k.deleted_at IS NULL
              WHERE l.parent_line_id = ? AND l.deleted_at IS NULL`
          )
          .get(id) !== undefined
      )
        throw constructionError(
          "CONFLICT",
          "Bu kalem bir taşeron sözleşmesinde var; silinemez."
        );
    },
  });
  return {
    ...service,
    restore: (item) => {
      const { contract } = data.db
        .prepare(
          "SELECT contract_id AS contract FROM construction_contract_line WHERE id = ?"
        )
        .get(item.id) as { contract: string };
      needOpen(world, contract);
      return service.restore(item);
    },
  };
};

/** Writes a lump sum's line amounts again after its contract amount changed. */
const recountLines = (world: ConstructionWorld, contract: Contract): void => {
  const store = createStore(world.data, CONSTRUCTION_TABLE.contract_line);
  for (const row of contractLines(world, contract.id)) {
    const amount = lineTotal(contract, row);
    if (amount !== row.amount) store.update(row.id, row.version, { amount });
  }
};

/**
 * An estimate's works as a contract's lines: item by item with its quantity and price, or, for a
 * lump sum, a line for each work group with its share.
 */
const linesFromEstimate = (
  world: ConstructionWorld,
  id: string,
  { groups, lines }: EstimateSheet
): number => {
  const contract = needContract(world, id);
  const service = createStore(world.data, CONSTRUCTION_TABLE.contract_line);
  const shares = sharesOf(groups.map(({ total }) => total));
  const rows =
    contract.kind === "lump_sum"
      ? groups.map(({ name }, index) => ({
          item_id: null,
          group_name: name,
          code: String(index + 1),
          description: name,
          unit: "%",
          contract_qty: 0,
          unit_price: 0,
          weight: shares[index] as number,
        }))
      : lines.map((line) => ({
          item_id: line.item,
          group_name: line.group_name,
          code: line.code,
          description: line.description,
          unit: line.unit,
          contract_qty: line.qty,
          unit_price: line.unit_price,
          weight: 0,
        }));
  rows.forEach((row, sort_order) => {
    const code_key = uniqueKey(row.code);
    service.insert({
      ...row,
      contract_id: id,
      code_key,
      amount: lineTotal(contract, { ...row, is_addition: false }),
      is_addition: 0,
      parent_line_id:
        contract.parent === null
          ? null
          : (parentLine(world, contract, code_key, row.group_name)?.id ?? null),
      sort_order,
    });
  });
  return rows.length;
};

export { contractLineRecord, contractLines, linesFromEstimate, recountLines };
