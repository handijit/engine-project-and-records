import { uniqueKey } from "@handijitcom/data";
import { createSequences, createStore } from "@handijitcom/data/sqlite";
import { asPrice4, asQty4, lineAmount, mulDiv } from "@handijitcom/decimal";
import type { RecordService, RecordServiceRow } from "@handijitcom/engine-kit";
import {
  operation,
  operationTable,
  tableRecord,
} from "@handijitcom/engine-kit/sqlite";
import type { OperationTable } from "@handijitcom/engine-kit/sqlite";
import {
  compareEstimates,
  constructionError,
  ESTIMATE,
  ESTIMATE_LINE,
  ITEM,
  PRICE_LIST,
} from "@handijitcom/engine-project-and-records";
import type {
  ItemDifference,
  EstimateSheet,
  SheetLine,
} from "@handijitcom/engine-project-and-records";
import { z } from "zod";

import { needOpen } from "../contract";
import { linesFromEstimate } from "../contract-lines";
import { registerEstimateOutputs } from "../outputs/estimate";
import { CONSTRUCTION_TABLE } from "../schema";
import { isTaken, lastGroup, listWord, nextNumber } from "../words";
import type { ConstructionWorld } from "../world";

const LINE_OWNER = "construction.estimate_line";

/** How many measures a line's quantity is made of; none: it was written by hand. */
const MEASURES = `(SELECT COUNT(*) FROM construction_quantity_line q
  WHERE q.owner_type = '${LINE_OWNER}' AND q.owner_id = t.id AND q.deleted_at IS NULL)`;

/** Whether a line's work is of the firm's own lists: its words and its price are the user's. */
const IS_OWN = `EXISTS (SELECT 1 FROM construction_price_list o
  WHERE o.id = i.price_list_id AND o.kind = 'private')`;

const sheetOf = (
  { data: { db } }: Pick<ConstructionWorld, "data">,
  estimate: string
): EstimateSheet => {
  const lines = db
    .prepare(
      `SELECT t.id AS id, t.version AS version, t.group_name AS group_name, t.item_id AS item,
        i.code AS code, i.description AS description, i.unit AS unit,
        t.qty AS qty, t.unit_price AS unit_price, t.amount AS amount, ${MEASURES} AS measure_count,
        ${IS_OWN} AS is_own
        FROM construction_estimate_line t JOIN construction_item i ON i.id = t.item_id
        WHERE t.estimate_id = ? AND t.deleted_at IS NULL ORDER BY t.sort_order, t.id`
    )
    .all(estimate)
    .map((row) => ({
      ...(row as SheetLine),
      is_own: (row as { is_own: number }).is_own === 1,
    }));
  const groups = new Map<string, number>();
  for (const { amount, group_name } of lines)
    groups.set(group_name, (groups.get(group_name) ?? 0) + amount);
  return {
    lines,
    groups: [...groups].map(([name, total]) => ({ name, total })),
    total: lines.reduce((total, { amount }) => total + amount, 0),
  };
};

const amountOf = (qty: number, price: number): number =>
  lineAmount(asQty4(qty), asPrice4(price));

/** The live revision after this one. */
const newerOf = (
  { data: { db } }: Pick<ConstructionWorld, "data">,
  { code, revision }: Readonly<Record<string, unknown>>
): boolean =>
  db
    .prepare(
      `SELECT 1 FROM construction_estimate
        WHERE code_key = ? AND revision > ? AND deleted_at IS NULL`
    )
    .get(uniqueKey(code as string), revision as number) !== undefined;

const need = ({ record }: ConstructionWorld, id: string): RecordServiceRow => {
  const row = record(ESTIMATE.id).get(id);
  if (row === null) throw constructionError("NOT_FOUND", "Keşif bulunamadı.");
  return row;
};
/** The estimate when it may still be worked on. */
const needDraft = (world: ConstructionWorld, id: string): RecordServiceRow => {
  const row = need(world, id);
  if (row["status"] !== "draft")
    throw constructionError(
      "WRONG_STATUS",
      row["status"] === "transferred"
        ? "Sözleşmeye aktarılan keşif değiştirilemez; yeni revizyon açın."
        : "Önceki revizyon değiştirilemez; son revizyonda çalışın."
    );
  return row;
};

const estimateRecord = (world: ConstructionWorld): RecordService => {
  const { data } = world;
  const sequences = createSequences(data);
  const store = createStore(data, CONSTRUCTION_TABLE.estimate);
  /** The revision an estimate was made from goes back to work when it goes, and rests when it is back. */
  const setParent = (id: string, from: string, status: string): void => {
    const row = data.db
      .prepare(
        `SELECT p.id AS id, p.version AS version, p.status AS status
          FROM construction_estimate t JOIN construction_estimate p ON p.id = t.parent_id
          WHERE t.id = ?`
      )
      .get(id) as { id: string; version: number; status: string } | undefined;
    if (row?.status === from) store.update(row.id, row.version, { status });
  };
  const service = tableRecord(data, {
    table: CONSTRUCTION_TABLE.estimate,
    select: `t.code || ' R' || t.revision AS reference, t.code AS code, t.revision AS revision,
      t.name AS name, t.price_list_id AS price_list, t.status AS status,
      (SELECT p.title FROM construction_price_list p WHERE p.id = t.price_list_id) AS price_list_name,
      (SELECT IFNULL(SUM(l.amount), 0) FROM construction_estimate_line l
        WHERE l.estimate_id = t.id AND l.deleted_at IS NULL) AS total,
      (SELECT COUNT(*) FROM construction_estimate_line l
        WHERE l.estimate_id = t.id AND l.deleted_at IS NULL) AS line_count`,
    sorts: { code: "t.code_key" },
    name: "t.revision DESC",
    filters: { status: "t.status" },
    write: ({ value, previous }) => {
      const price_list_id = value("price_list");
      const name = value("name");
      if (previous === null) {
        const code = sequences.next("construction.estimate", {
          prefix: "KŞF-",
          width: 6,
        }).text;
        return {
          code,
          code_key: uniqueKey(code),
          name,
          revision: 1,
          parent_id: null,
          price_list_id,
          status: "draft",
        };
      }
      needDraft(world, previous.id);
      if (
        previous["price_list"] !== null &&
        previous["price_list"] !== price_list_id &&
        previous["line_count"] !== 0
      )
        throw constructionError(
          "CONFLICT",
          "Pozu olan keşfin listesi “Yeniden fiyatla” ile değişir.",
          "price_list"
        );
      return { name, price_list_id };
    },
    canRemove: (row) => {
      if (row["status"] === "transferred")
        throw constructionError(
          "WRONG_STATUS",
          "Sözleşmeye aktarılan keşif silinemez."
        );
      if (newerOf(world, row))
        throw constructionError(
          "WRONG_STATUS",
          "Bu keşfin yeni revizyonu var; önce onu silin."
        );
    },
    removed: ({ id }) => {
      setParent(id, "final", "draft");
    },
  });
  return {
    ...service,
    restore: (item) => {
      const { parent } = data.db
        .prepare(
          `SELECT p.id AS parent FROM construction_estimate t
            LEFT JOIN construction_estimate p ON p.id = t.parent_id WHERE t.id = ?`
        )
        .get(item.id) as { parent: string | null };
      if (parent !== null) {
        const before = service.get(parent);
        if (before === null)
          throw constructionError(
            "CONFLICT",
            "Bu keşfin önceki revizyonu da silindi; önce onu geri alın."
          );
        if (newerOf(world, before))
          throw constructionError(
            "CONFLICT",
            "Bu keşfin başka bir revizyonu açıldı; silinen geri alınamaz."
          );
      }
      const row = service.restore(item);
      setParent(item.id, "draft", "final");
      return row;
    },
    // `KŞF-000012 R2`, or the number alone for its last revision.
    find: (_field, value) => {
      const [, code, revision] = /^(.*?)(?:\s+R(\d+))?$/iu.exec(
        value.trim()
      ) as unknown as [string, string, string | undefined];
      return (
        data.db
          .prepare(
            `SELECT id FROM construction_estimate WHERE code_key = ? AND deleted_at IS NULL
              ${revision === undefined ? "" : "AND revision = ?"} ORDER BY revision DESC LIMIT 1`
          )
          .all(
            uniqueKey(code),
            ...(revision === undefined ? [] : [Number(revision)])
          ) as { id: string }[]
      ).map(({ id }) => id);
    },
  };
};

type Priced = {
  readonly id: string;
  readonly code: string;
  readonly unit_price: number;
};
const PRICED = `SELECT i.id AS id, i.code AS code, i.unit_price AS unit_price
  FROM construction_item i LEFT JOIN construction_price_list p ON p.id = i.price_list_id
  WHERE i.deleted_at IS NULL AND p.deleted_at IS NULL`;

/** The list the works of no list are kept in, written straight into an estimate. */
const OWN_LIST = "Kendi pozlarım";
/** A record saved for the first time. */
const NEW = { id: null, version: null };

/** Keeps a work of no list as the firm's own, under its number or the next one. */
const ownItem = (
  world: ConstructionWorld,
  values: Readonly<
    Record<"description" | "unit", string> & {
      code: string | null;
      unit_price: number;
    }
  >
): Priced => {
  const {
    clock,
    data: { db },
    record,
  } = world;
  const list =
    (
      db
        .prepare(
          `SELECT id FROM construction_price_list
            WHERE kind = 'private' AND source = ? AND deleted_at IS NULL ORDER BY year DESC LIMIT 1`
        )
        .get(OWN_LIST) as { id: string } | undefined
    )?.id ??
    record(PRICE_LIST.id).save(
      {
        ...NEW,
        values: {
          source: OWN_LIST,
          year: Number(clock.today().slice(0, 4)),
          kind: "private",
        },
      },
      null
    );
  const code =
    values.code ??
    nextNumber(
      db
        .prepare("SELECT code FROM construction_item WHERE deleted_at IS NULL")
        .all() as { code: string }[]
    );
  const id = record(ITEM.id).save(
    {
      ...NEW,
      values: { ...values, code, price_list: list, kind: "item" },
    },
    null
  );
  return { id, code, unit_price: values.unit_price };
};

/** An item by its number: the estimate's list first, then the new prices and the firm's own lists. */
const itemByCode = (
  { data: { db } }: ConstructionWorld,
  code: string,
  priceList: string | null
): Priced | undefined => {
  const found = db
    .prepare(
      `${PRICED} AND i.code_key = ? AND (? IS NULL OR i.price_list_id = ?
          OR i.price_list_id IS NULL OR p.kind = 'private')
        ORDER BY i.price_list_id IS ? DESC, i.price_list_id IS NULL DESC, p.year DESC`
    )
    .all(uniqueKey(code), priceList, priceList, priceList) as Priced[];
  if (priceList === null && found.length > 1)
    throw constructionError(
      "INVALID",
      "Bu poz no birden çok listede var; önce keşfin fiyat listesini seçin.",
      "code"
    );
  return found[0];
};

const lineRecord = (world: ConstructionWorld): RecordService => {
  const { data } = world;
  /** The line's own work, with what is written of it now when it is the firm's own. */
  const kept = (
    value: (field: string) => unknown,
    previous: RecordServiceRow
  ): Priced => {
    const id = previous["item"] as string;
    const unit_price = value("unit_price") as number;
    if (
      (["description", "unit", "unit_price"] as const).some(
        (field) => value(field) !== previous[field]
      )
    ) {
      const items = world.record(ITEM.id);
      const row = items.get(id) as RecordServiceRow;
      if (row["source"] !== "private")
        throw constructionError(
          "WRONG_STATUS",
          "Listeden gelen pozun tanımı, birimi ve fiyatı burada değişmez; kendi işiniz için yeni satır yazın."
        );
      items.save(
        {
          id,
          version: row.version,
          values: {
            description: value("description") as string,
            unit: value("unit") as string,
            unit_price,
          },
        },
        row
      );
    }
    return { id, code: previous["code"] as string, unit_price };
  };
  const itemOf = (
    value: (field: string) => unknown,
    previous: RecordServiceRow | null,
    priceList: string | null
  ): Priced => {
    const item = value("item") as string | null;
    const code = value("code") as string | null;
    if (previous !== null && code === previous["code"]) {
      if (item === previous["item"]) return kept(value, previous);
    } else if (previous !== null || item === null) {
      const found =
        code === null ? undefined : itemByCode(world, code, priceList);
      if (found !== undefined) return found;
      const description = value("description") as string | null;
      if (previous !== null || description === null)
        throw constructionError(
          "INVALID",
          code === null
            ? "Poz no ya da tanım yazın."
            : `${
                priceList === null
                  ? "Bu poz no hiçbir listede yok"
                  : "Bu poz no keşfin fiyat listesinde yok"
              }${previous === null ? "; kendi işinizse tanımını da yazın." : "."}`,
          "code"
        );
      const unit = value("unit") as string | null;
      if (unit === null)
        throw constructionError("INVALID", "Birimi yazın.", "unit");
      return ownItem(world, {
        code,
        description,
        unit,
        unit_price: (value("unit_price") as number | null) ?? 0,
      });
    }
    const found = data.db.prepare(`${PRICED} AND i.id = ?`).get(item) as
      Priced | undefined;
    if (found === undefined)
      throw constructionError("INVALID", "Poz no yazın.", "code");
    return found;
  };
  const service = tableRecord(data, {
    table: CONSTRUCTION_TABLE.estimate_line,
    select: `t.estimate_id AS estimate, t.group_name AS group_name, t.item_id AS item,
      i.code AS code, i.description AS description, i.unit AS unit, t.qty AS qty,
      t.unit_price AS unit_price, t.amount AS amount, ${MEASURES} AS measure_count,
      ${IS_OWN} AS is_own, t.sort_order AS sort_order`,
    booleans: ["is_own"],
    joins: `JOIN construction_item i ON i.id = t.item_id
      JOIN construction_estimate e ON e.id = t.estimate_id AND e.deleted_at IS NULL`,
    search: "i.search",
    sorts: { code: "i.code_key" },
    name: "t.sort_order",
    filters: { estimate: "t.estimate_id" },
    write: ({ value, previous }) => {
      const estimate = needDraft(world, value("estimate") as string);
      if (previous !== null && previous["estimate"] !== estimate.id)
        throw constructionError(
          "INVALID",
          "Poz başka bir keşfe taşınamaz.",
          "estimate"
        );
      const item = itemOf(
        value,
        previous,
        estimate["price_list"] as string | null
      );
      const group_name = listWord(
        data,
        "work_group",
        (value("group_name") as string | null) ??
          lastGroup(
            data,
            "construction_estimate_line",
            "estimate_id",
            estimate.id
          )
      );
      if (
        isTaken(
          data,
          "construction_estimate_line",
          "estimate_id = ? AND group_name = ? AND item_id = ?",
          [estimate.id, group_name, item.id],
          previous?.id
        )
      )
        throw constructionError(
          "CONFLICT",
          "Bu poz bu iş grubunda var; miktarını orada artırın.",
          "code"
        );
      const qty = (value("qty") as number | null) ?? 0;
      if (
        previous !== null &&
        previous["measure_count"] !== 0 &&
        previous["qty"] !== qty
      )
        throw constructionError(
          "INVALID",
          "Bu miktar metrajdan geliyor; metrajı açıp değiştirin.",
          "qty"
        );
      return {
        estimate_id: estimate.id,
        group_name,
        item_id: item.id,
        unit_price: item.unit_price,
        qty,
        amount: amountOf(qty, item.unit_price),
        sort_order:
          previous?.["sort_order"] ??
          (
            data.db
              .prepare(
                `SELECT IFNULL(MAX(sort_order), -1) + 1 AS next
                  FROM construction_estimate_line WHERE estimate_id = ?`
              )
              .get(estimate.id) as { next: number }
          ).next,
      };
    },
    canRemove: ({ estimate }) => {
      needDraft(world, estimate as string);
    },
  });
  return {
    ...service,
    restore: (item) => {
      const { estimate } = data.db
        .prepare(
          "SELECT estimate_id AS estimate FROM construction_estimate_line WHERE id = ?"
        )
        .get(item.id) as { estimate: string };
      needDraft(world, estimate);
      return service.restore(item);
    },
  };
};

type Missing = { readonly code: string; readonly description: string };

/**
 * A new revision of an estimate with its lines and their take-offs; with a price list, each item
 * is that list's of the same number. An item the list lacks stays with its price and is named.
 */
const createRevision = (
  world: ConstructionWorld,
  id: string,
  priceList?: string
): { readonly id: string; readonly missing: readonly Missing[] } => {
  const { data, quantities } = world;
  const source = need(world, id);
  if (newerOf(world, source))
    throw constructionError(
      "WRONG_STATUS",
      "Bu keşfin daha yeni bir revizyonu var; onu açın."
    );
  const estimates = createStore(data, CONSTRUCTION_TABLE.estimate);
  const lines = createStore(data, CONSTRUCTION_TABLE.estimate_line);
  const code = source["code"] as string;
  const revision = estimates.insert({
    code,
    code_key: uniqueKey(code),
    name: source["name"] as string,
    revision: (source["revision"] as number) + 1,
    parent_id: id,
    price_list_id: priceList ?? (source["price_list"] as string | null),
    status: "draft",
  }).id as string;
  if (source["status"] === "draft")
    estimates.update(id, source.version, { status: "final" });
  const inList = data.db.prepare(
    `${PRICED} AND i.price_list_id = ? AND i.code_key = ?`
  );
  const own = data.db.prepare(
    `${PRICED} AND i.price_list_id IS NULL AND i.id = ?`
  );
  const missing: Missing[] = [];
  sheetOf(world, id).lines.forEach((line, sort_order) => {
    const priced =
      priceList === undefined
        ? undefined
        : ((inList.get(priceList, uniqueKey(line.code)) ??
            own.get(line.item)) as Priced | undefined);
    if (priceList !== undefined && priced === undefined)
      missing.push({ code: line.code, description: line.description });
    const unit_price = priced?.unit_price ?? line.unit_price;
    const added = lines.insert({
      estimate_id: revision,
      group_name: line.group_name,
      item_id: priced?.id ?? line.item,
      unit_price,
      qty: line.qty,
      amount: amountOf(line.qty, unit_price),
      sort_order,
    }).id as string;
    quantities.copy(LINE_OWNER, line.id, added);
  });
  return { id: revision, missing };
};

/** What an estimate's analysed prices take of each material, hour of work and machine. */
const materialsOf = (
  world: ConstructionWorld,
  estimate: string
): {
  readonly rows: readonly {
    readonly id: string;
    readonly code: string;
    readonly description: string;
    readonly unit: string;
    readonly kind: string;
    readonly qty: number;
  }[];
  /** How many of the estimate's items have no analysis. */
  readonly without: number;
} => {
  const parts = world.data.db
    .prepare(
      `SELECT c.id AS id, c.code AS code, c.description AS description, c.unit AS unit,
        c.kind AS kind, a.qty AS per, t.qty AS qty
        FROM construction_estimate_line t
        JOIN construction_analysis_line a ON a.item_id = t.item_id AND a.deleted_at IS NULL
        JOIN construction_item c ON c.id = a.component_item_id
        WHERE t.estimate_id = ? AND t.deleted_at IS NULL
        ORDER BY CASE c.kind WHEN 'material' THEN 0 WHEN 'labour' THEN 1 WHEN 'machine' THEN 2
          ELSE 3 END, c.code_key`
    )
    .all(estimate) as {
    id: string;
    code: string;
    description: string;
    unit: string;
    kind: string;
    per: number;
    qty: number;
  }[];
  const needed = new Map<string, Omit<(typeof parts)[number], "per">>();
  for (const { per, qty, ...part } of parts)
    needed.set(part.id, {
      ...part,
      qty: (needed.get(part.id)?.qty ?? 0) + mulDiv(per, qty, 10_000),
    });
  const { without } = world.data.db
    .prepare(
      `SELECT COUNT(*) AS without FROM construction_estimate_line t
        WHERE t.estimate_id = ? AND t.deleted_at IS NULL AND NOT EXISTS (SELECT 1
          FROM construction_analysis_line a WHERE a.item_id = t.item_id AND a.deleted_at IS NULL)`
    )
    .get(estimate) as { without: number };
  return { rows: [...needed.values()], without };
};

/** The estimates a report is of, the newest first. */
const estimateChoices = (
  { data: { db } }: ConstructionWorld,
  where = ""
): readonly { value: string; label: string }[] =>
  db
    .prepare(
      `SELECT id AS value, code || ' · ' || name || ' (revizyon ' || revision || ')' AS label
        FROM construction_estimate WHERE deleted_at IS NULL ${where}
        ORDER BY code_key DESC, revision DESC`
    )
    .all() as { value: string; label: string }[];

/** A revision beside the one it was opened out of. */
const compareRevision = (
  world: ConstructionWorld,
  id: string
): readonly ItemDifference[] => {
  const { parent } = world.data.db
    .prepare(
      "SELECT parent_id AS parent FROM construction_estimate WHERE id = ?"
    )
    .get(id) as { parent: string };
  return compareEstimates(
    sheetOf(world, parent).lines,
    sheetOf(world, id).lines
  );
};

const asked = z.object({ estimate: z.string() });

/** Gives an estimate's works to a contract that is being opened out of it; the estimate rests. */
const transferEstimate = (
  world: ConstructionWorld,
  estimate: string,
  contract: string
): void => {
  const { data } = world;
  const source = needDraft(world, estimate);
  const sheet = sheetOf(world, estimate);
  if (sheet.lines.length === 0)
    throw constructionError("INVALID", "Bu keşifte henüz poz yok.");
  linesFromEstimate(world, contract, sheet);
  createStore(data, CONSTRUCTION_TABLE.estimate).update(
    estimate,
    source.version,
    { status: "transferred" }
  );
  createStore(data, CONSTRUCTION_TABLE.contract).update(
    contract,
    needOpen(world, contract).version,
    { estimate_id: estimate }
  );
};

/** `estimate`: the estimates, their lines, their revisions and what is read out of them. */
const estimateModule = (world: ConstructionWorld): OperationTable => {
  const { bridge, data, operations, quantities, record } = world;
  const lines = createStore(data, CONSTRUCTION_TABLE.estimate_line);
  const lineOf = (id: string) => {
    const row = record(ESTIMATE_LINE.id).get(id);
    if (row === null)
      throw constructionError("NOT_FOUND", "Keşif pozu bulunamadı.");
    return row;
  };
  quantities.own(LINE_OWNER, {
    open: (id) => {
      needDraft(world, lineOf(id)["estimate"] as string);
    },
    written: (id, qty) => {
      const row = lineOf(id);
      lines.update(id, row.version, {
        qty,
        amount: amountOf(qty, row["unit_price"] as number),
      });
    },
  });
  registerEstimateOutputs(world, {
    need: (id) => need(world, id),
    sheet: (id) => sheetOf(world, id),
  });
  return {
    ...bridge(ESTIMATE, estimateRecord(world)),
    ...bridge(ESTIMATE_LINE, lineRecord(world)),
    ...operationTable(operations, "estimate", {
      "estimate.sheet": operation({
        input: asked,
        run: ({ estimate }) => sheetOf(world, need(world, estimate).id),
      }),
      "estimate.revisions": operation({
        input: asked,
        run: ({ estimate }) => {
          const { code } = need(world, estimate);
          return (
            data.db
              .prepare(
                `SELECT id FROM construction_estimate WHERE code = ? AND deleted_at IS NULL
                  ORDER BY revision DESC`
              )
              .all(code as string) as { id: string }[]
          ).map(({ id }) => need(world, id));
        },
      }),
      "estimate.compare": operation({
        input: z.object({ before: z.string(), after: z.string() }),
        run: ({ after, before }) =>
          compareEstimates(
            sheetOf(world, need(world, before).id).lines,
            sheetOf(world, need(world, after).id).lines
          ),
      }),
      "estimate.materials": operation({
        input: asked,
        run: ({ estimate }) => materialsOf(world, need(world, estimate).id),
      }),
      "estimate.revise": operation({
        input: asked,
        undo: "Revizyon açıldı",
        run: ({ estimate }) => ({ id: createRevision(world, estimate).id }),
      }),
      /** The estimate's works become the contract's lines, and the estimate rests. */
      "estimate.reprice": operation({
        input: asked.extend({ priceList: z.string() }),
        undo: "Keşif yeniden fiyatlandı",
        run: ({ estimate, priceList }) => {
          if (record(PRICE_LIST.id).get(priceList) === null)
            throw constructionError(
              "NOT_FOUND",
              "Fiyat listesi bulunamadı.",
              "priceList"
            );
          return createRevision(world, estimate, priceList);
        },
      }),
    }),
  };
};

export {
  compareRevision,
  estimateChoices,
  estimateModule,
  materialsOf,
  transferEstimate,
};
