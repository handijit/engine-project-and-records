import { mulDiv } from "@handijitcom/decimal";
import {
  CONTRACT_ROLES,
  CONTRACT_STATES,
  DEDUCTION_KINDS,
  doneAmount,
  isShared,
  MEASUREMENT_STATES,
  monthText,
  PAYMENT_KINDS,
} from "@handijitcom/engine-project-and-records";
import type {
  FilterValues,
  ReportChoice,
  ReportDefinition,
  ReportFilter,
  ReportGroup,
  ReportNoteRead,
} from "@handijitcom/report";

import { needContract } from "./contract";
import { doerSql, titleSql } from "./firm";
import { subCompareOf, varianceOf } from "./follow";
import { ledgerOf } from "./ledger";
import {
  compareRevision,
  estimateChoices,
  materialsOf,
} from "./modules/estimate";
import { leftSql, receivedSql } from "./receipt";
import type { ConstructionWorld } from "./world";

/** Raporlar's headings: the modules that have reports, in order. */
const REPORT_GROUPS: readonly ReportGroup[] = Object.freeze([
  { id: "payment", label: "Hakediş" },
  { id: "ledger", label: "Taşeron ve iş programı" },
  { id: "measurement", label: "Ataşman" },
  { id: "estimate", label: "Keşif" },
]);

type Option = { readonly value: string; readonly label: string };
/** A choice column in the user's words. */
const words = (column: string, options: readonly Option[]): string =>
  `CASE ${column} ${options
    .map(({ value, label }) => `WHEN '${value}' THEN '${label}'`)
    .join(" ")} ELSE '' END`;
/** The filter's choices over such a column. */
const choices = (options: readonly Option[]): readonly ReportChoice[] =>
  options.map(({ label }) => ({ value: label, label }));

/** Rows worked out in the program as the report's source. */
const rowsAs = (
  columns: readonly string[],
  rows: readonly Readonly<Record<string, string | number | null>>[]
) => ({
  sql: `SELECT ${columns
    .map((column) => `json_extract(value, '$.${column}') AS ${column}`)
    .join(", ")} FROM json_each(?)`,
  params: [JSON.stringify(rows)],
});

/** All of a line paid by its share, `Qty4`. */
const HUNDRED = 1_000_000;

/** What the records' choices of a filter are, the newest first. */
const contractChoices = (
  { data: { db } }: ConstructionWorld,
  where = ""
): readonly { value: string; label: string }[] =>
  db
    .prepare(
      `SELECT t.id AS value, t.code || ' · ' || ${titleSql("t")} AS label FROM construction_contract t
        WHERE t.deleted_at IS NULL ${where}
        ORDER BY t.status <> 'active', t.role <> 'main', t.code_key DESC`
    )
    .all() as { value: string; label: string }[];

/** The record a report is of: it opens with the first of them. */
const ofOne = (
  key: string,
  label: string,
  options: readonly { value: string; label: string }[],
  column?: string
): ReportFilter => {
  const [first] = options;
  return {
    key,
    label,
    type: "choice",
    required: true,
    options,
    ...(column === undefined ? {} : { column }),
    ...(first === undefined ? {} : { default: first.value }),
  };
};
const asked = (values: FilterValues, key: string): string =>
  values[key] as string;

const PAYMENT_NAME = `p.no || CASE WHEN p.is_opening = 1 THEN ' (programdan önce)' ELSE '' END`;

/** What the report's contract and period have and its totals leave out. */
const waitingNote = (
  values: FilterValues,
  read: ReportNoteRead
): string | null => {
  const { from, to } = (values["period"] ?? {}) as Partial<
    Readonly<Record<"from" | "to", string | null>>
  >;
  const count = read(
    `SELECT COUNT(*) AS count FROM construction_payment p
      WHERE p.contract_id = ? AND p.status <> 'approved' AND p.deleted_at IS NULL
        AND p.period_end >= ? AND p.period_end <= ?`,
    [asked(values, "contract"), from ?? "", to ?? "9999-12-31"]
  )?.["count"];
  return count === 0
    ? null
    : `Onay bekleyen ${String(count)} hakediş toplama girmedi.`;
};

const paymentSummary = (contracts: ReportFilter): ReportDefinition => ({
  id: "payment-summary",
  group: "payment",
  title: "Hakediş özeti",
  description:
    "Bir sözleşmenin onaylı hakedişleri dönem dönem: tutar, fiyat farkı, KDV, kesintiler ve ödenecek.",
  keywords: "hakediş dönem ödenecek tahakkuk",
  source: `SELECT p.id AS id, p.contract_id AS contract_id, p.no AS no, ${PAYMENT_NAME} AS name,
      ${words("p.kind", PAYMENT_KINDS)} AS kind, p.period_start AS period_start,
      p.period_end AS period_end,
      p.a_amount AS a, p.e_amount AS e,
      (SELECT IFNULL(SUM(x.amount), 0) FROM construction_payment_escalation x
        WHERE x.payment_id = p.id AND x.deleted_at IS NULL)
        + CASE WHEN p.is_opening = 1 THEN p.b_amount ELSE 0 END AS escalation,
      p.f_amount AS f, p.g_amount AS g, p.h_amount AS h, p.payable_amount AS payable,
      ${receivedSql("p")} AS received, ${leftSql("p")} AS "left"
    FROM construction_payment p WHERE p.status = 'approved' AND p.deleted_at IS NULL`,
  rowKey: "id",
  fields: ["contract_id", "no"],
  columns: [
    { key: "name", label: "Hakediş no", kind: "text", sort: "no" },
    { key: "kind", label: "Tür", kind: "text" },
    { key: "period_start", label: "Dönem başı", kind: "date" },
    { key: "period_end", label: "Dönem sonu", kind: "date", sort: true },
    { key: "a", label: "Yapılan iş (toplam)", kind: "money" },
    { key: "escalation", label: "Fiyat farkı", kind: "money", total: "sum" },
    { key: "e", label: "Hakediş tutarı", kind: "money", total: "sum" },
    { key: "f", label: "KDV", kind: "money", total: "sum" },
    { key: "g", label: "Tahakkuk", kind: "money", total: "sum" },
    { key: "h", label: "Kesintiler", kind: "money", total: "sum" },
    { key: "payable", label: "Ödenecek", kind: "money", total: "sum" },
    {
      key: "received",
      label: "Alınan / ödenen",
      kind: "money",
      total: "sum",
    },
    { key: "left", label: "Kalan", kind: "money", total: "sum" },
  ],
  filters: [
    contracts,
    {
      key: "period",
      label: "Dönem sonu",
      type: "dateRange",
      column: "period_end",
    },
  ],
  sort: { key: "name", direction: "asc" },
  note: waitingNote,
});

const lineProgress = (
  world: ConstructionWorld,
  contracts: ReportFilter
): ReportDefinition => {
  const COLUMNS = [
    "id",
    "sort",
    "group_name",
    "code",
    "description",
    "unit",
    "planned",
    "done",
    "remaining",
    "share",
    "amount",
    "done_amount",
    "remaining_amount",
  ];
  return {
    id: "line-progress",
    group: "payment",
    title: "Poz bazında gerçekleşme",
    description:
      "Her pozun sözleşmedeki miktarı, bugüne kadar onaylanan ataşmanlarla yapılanı ve kalanı. Hakedişe girmemiş miktarlar düzeltilebilir.",
    keywords: "poz sözleşme gerçekleşen kalan miktar",
    source: (values) => {
      const contract = needContract(world, asked(values, "contract"));
      return rowsAs(
        COLUMNS,
        ledgerOf(world, contract.id, world.clock.today()).map((line, sort) => {
          const isPercent = isShared(contract, line);
          const planned = isPercent ? HUNDRED : line.contract_qty;
          const done_amount = doneAmount(contract, line, line.cum);
          return {
            id: line.id,
            sort,
            group_name: line.group_name,
            code: line.code,
            description: line.description,
            unit: isPercent ? "%" : line.unit,
            planned,
            done: line.cum,
            remaining: planned - line.cum,
            share: planned === 0 ? null : mulDiv(line.cum, 10_000, planned),
            amount: line.amount,
            done_amount,
            remaining_amount: line.amount - done_amount,
          };
        })
      );
    },
    rowKey: "id",
    fields: ["sort"],
    columns: [
      { key: "group_name", label: "İş grubu", kind: "text", hidden: true },
      { key: "code", label: "Poz no", kind: "code", sort: "sort" },
      { key: "description", label: "Tanım", kind: "text" },
      { key: "unit", label: "Birim", kind: "text" },
      { key: "planned", label: "Sözleşme miktarı", kind: "quantity" },
      { key: "done", label: "Yapılan", kind: "quantity" },
      { key: "remaining", label: "Kalan", kind: "quantity" },
      { key: "share", label: "Gerçekleşen", kind: "pct", sort: true },
      { key: "amount", label: "Sözleşme tutarı", kind: "money", total: "sum" },
      {
        key: "done_amount",
        label: "Yapılan tutar",
        kind: "money",
        total: "sum",
        sort: true,
      },
      {
        key: "remaining_amount",
        label: "Kalan tutar",
        kind: "money",
        total: "sum",
        sort: true,
      },
    ],
    filters: [contracts],
    groupings: [
      { key: "group", label: "İş grubuna göre", columns: ["group_name"] },
    ],
    sort: { key: "code", direction: "asc" },
  };
};

const deductions = (contracts: ReportFilter): ReportDefinition => ({
  id: "deductions",
  group: "payment",
  title: "Kesinti dökümü",
  description:
    "Onaylı hakedişlerde kesilenler ve iade edilenler; kesintiye ya da hakedişe göre toplanır.",
  keywords: "kesinti stopaj damga tevkifat teminat avans iade ceza",
  source: `SELECT d.id AS id, p.contract_id AS contract_id, p.no AS no, ${PAYMENT_NAME} AS name,
      p.period_end AS period_end, d.label AS label, ${words("d.kind", DEDUCTION_KINDS)} AS kind,
      d.base_amount AS base_amount, d.rate AS rate, d.amount AS amount, d.note AS note
    FROM construction_payment_deduction d JOIN construction_payment p ON p.id = d.payment_id
    WHERE p.status = 'approved' AND p.deleted_at IS NULL AND d.deleted_at IS NULL
      AND d.amount <> 0`,
  rowKey: "id",
  fields: ["contract_id", "no"],
  columns: [
    { key: "name", label: "Hakediş no", kind: "text", sort: "no" },
    { key: "period_end", label: "Dönem sonu", kind: "date", sort: true },
    { key: "label", label: "Kesinti", kind: "text" },
    { key: "kind", label: "Tür", kind: "text", hidden: true },
    { key: "base_amount", label: "Neyin üzerinden", kind: "money" },
    // A share as a percent: 0,030000 is %3.
    { key: "rate", label: "Oran (%)", kind: "scaled", scale: 4 },
    { key: "amount", label: "Tutar", kind: "money", total: "sum", sort: true },
    { key: "note", label: "Nedeni", kind: "text" },
  ],
  filters: [
    contracts,
    {
      key: "period",
      label: "Dönem sonu",
      type: "dateRange",
      column: "period_end",
    },
    {
      key: "kind",
      label: "Tür",
      type: "choice",
      column: "kind",
      options: choices(DEDUCTION_KINDS),
    },
  ],
  groupings: [
    { key: "label", label: "Kesintiye göre", columns: ["label"] },
    { key: "payment", label: "Hakedişe göre", columns: ["name"] },
  ],
  sort: { key: "name", direction: "asc" },
  note: waitingNote,
});

const LAST = `SELECT id FROM construction_payment q WHERE q.contract_id = t.id
  AND q.status = 'approved' AND q.deleted_at IS NULL ORDER BY q.no DESC LIMIT 1`;
const paid = (column: string): string =>
  `(SELECT IFNULL(SUM(p.${column}), 0) FROM construction_payment p
    WHERE p.contract_id = t.id AND p.status = 'approved' AND p.deleted_at IS NULL)`;

/** What was paid and what is left, contract by contract: ours to take, or the subcontracts'. */
const contractTotals = (): ReportDefinition => ({
  id: "contract-totals",
  group: "payment",
  title: "Sözleşmelerin genel özeti",
  description:
    "Bütün sözleşmelerde onaylı hakedişlerin tahakkuku, kesintisi ve ödeneceği; kalan iş.",
  keywords: "genel özet sözleşme ödenecek tahakkuk kalan",
  source: `SELECT x.*, x.amount - x.done AS remaining,
      CAST(ROUND(x.done * 10000.0 / x.amount) AS INTEGER) AS share
    FROM (SELECT t.id AS id, t.code AS code, t.code_key AS code_sort, ${titleSql("t")} AS name,
        ${words("t.role", CONTRACT_ROLES)} AS role, ${words("t.status", CONTRACT_STATES)} AS status,
        t.amount AS amount, IFNULL(l.no, 0) AS payments, IFNULL(l.a_amount, 0) AS done,
        IFNULL(l.b_amount, 0) AS escalation, ${paid("g_amount")} AS g, ${paid("h_amount")} AS h,
        ${paid("payable_amount")} AS payable
      FROM construction_contract t
      LEFT JOIN construction_payment l ON l.id = (${LAST})
      WHERE t.deleted_at IS NULL) x`,
  rowKey: "id",
  fields: ["code_sort"],
  columns: [
    { key: "code", label: "Sözleşme no", kind: "code", sort: "code_sort" },
    { key: "name", label: "İşin adı", kind: "text" },
    { key: "status", label: "Durum", kind: "text", hidden: true },
    { key: "payments", label: "Son hakediş", kind: "integer" },
    { key: "amount", label: "Bedel", kind: "money", total: "sum", sort: true },
    { key: "done", label: "Yapılan iş", kind: "money", total: "sum" },
    { key: "share", label: "Gerçekleşen", kind: "pct", sort: true },
    {
      key: "payable",
      label: "Ödenecek",
      kind: "money",
      total: "sum",
      sort: true,
    },
    { key: "remaining", label: "Kalan iş", kind: "money", total: "sum" },
    { key: "escalation", label: "Fiyat farkı", kind: "money", total: "sum" },
    { key: "g", label: "Tahakkuk", kind: "money", total: "sum" },
    { key: "h", label: "Kesintiler", kind: "money", total: "sum" },
    { key: "role", label: "Sözleşme", kind: "text", hidden: true },
  ],
  filters: [
    {
      key: "role",
      label: "Sözleşme",
      type: "choice",
      column: "role",
      options: choices(CONTRACT_ROLES),
      // What is taken and what is given to the subcontracts make no sum together.
      default: CONTRACT_ROLES[0].label,
      required: true,
    },
    {
      key: "status",
      label: "Durum",
      type: "choice",
      column: "status",
      options: choices(CONTRACT_STATES),
    },
  ],
  sort: { key: "code", direction: "desc" },
});

const subComparison = (
  world: ConstructionWorld,
  contracts: ReportFilter
): ReportDefinition => ({
  id: "sub-comparison",
  group: "ledger",
  title: "Ana sözleşme ve taşeron karşılaştırması",
  description:
    "Taşerona verilen her pozda ana sözleşmede yapılan ile taşeronlarda yazılan miktar; aşım varsa farkı. Hakedişe girmemiş miktarlar düzeltilebilir.",
  keywords: "taşeron karşılaştırma aşım miktar",
  source: (values) =>
    rowsAs(
      [
        "id",
        "sort",
        "code",
        "description",
        "unit",
        "main_cum",
        "sub_cum",
        "over",
        "subs",
        "main_amount",
        "sub_amount",
        "margin",
        "is_over",
      ],
      subCompareOf(world, asked(values, "contract"), world.clock.today()).map(
        ({ over, subs, ...row }, sort) => ({
          id: row.id,
          sort,
          code: row.code,
          description: row.description,
          unit: row.unit,
          main_cum: row.main_cum,
          sub_cum: row.sub_cum,
          over,
          subs: subs.map(({ name }) => name).join(", "),
          main_amount: row.main_amount,
          sub_amount: row.sub_amount,
          margin: row.main_amount - row.sub_amount,
          is_over: over > 0 ? 1 : 0,
        })
      )
    ),
  rowKey: "id",
  fields: ["sort", "is_over"],
  columns: [
    { key: "code", label: "Poz no", kind: "code", sort: "sort" },
    { key: "description", label: "Tanım", kind: "text" },
    { key: "subs", label: "Taşeron", kind: "text" },
    { key: "unit", label: "Birim", kind: "text" },
    { key: "main_cum", label: "Ana sözleşmede yapılan", kind: "quantity" },
    { key: "sub_cum", label: "Taşeronlarda", kind: "quantity" },
    { key: "over", label: "Aşım", kind: "quantity", sort: true },
    {
      key: "main_amount",
      label: "Ana tutar",
      kind: "money",
      total: "sum",
    },
    {
      key: "sub_amount",
      label: "Taşeron tutarı",
      kind: "money",
      total: "sum",
    },
    { key: "margin", label: "Fark", kind: "money", total: "sum", sort: true },
  ],
  filters: [
    contracts,
    {
      key: "is_over",
      label: "Yalnız aşanlar",
      type: "boolean",
      column: "is_over",
    },
  ],
  sort: { key: "code", direction: "asc" },
});

const schedule = (
  world: ConstructionWorld,
  contracts: ReportFilter
): ReportDefinition => ({
  id: "schedule-variance",
  group: "ledger",
  title: "İş programı sapması",
  description:
    "Ay ay planlanan ve onaylı ataşmanlarla yapılan iş; programın ne kadar gerisinde ya da ilerisinde olduğu. Hakedişe girmemiş miktarlar düzeltilebilir.",
  keywords: "iş programı sapma gecikme planlanan gerçekleşen",
  source: (values) =>
    rowsAs(
      [
        "month",
        "name",
        "planned",
        "actual",
        "planned_total",
        "actual_total",
        "behind",
        "ahead",
      ],
      varianceOf(world, asked(values, "contract"), world.clock.today()).map(
        ({ variance, ...row }) => ({
          ...row,
          name: monthText(row.month),
          behind: variance !== null && variance < 0 ? -variance : null,
          ahead: variance !== null && variance > 0 ? variance : null,
        })
      )
    ),
  rowKey: "month",
  columns: [
    { key: "name", label: "Ay", kind: "text", sort: "month" },
    { key: "planned", label: "Planlanan", kind: "money", total: "sum" },
    { key: "actual", label: "Yapılan", kind: "money", total: "sum" },
    { key: "planned_total", label: "Planlanan toplam", kind: "money" },
    { key: "actual_total", label: "Yapılan toplam", kind: "money" },
    { key: "behind", label: "Geride", kind: "money" },
    { key: "ahead", label: "İleride", kind: "money" },
  ],
  filters: [contracts],
  sort: { key: "name", direction: "asc" },
});

const WAITING = MEASUREMENT_STATES.filter(({ value }) => value !== "approved");
const waitingMeasurements = (): ReportDefinition => ({
  id: "waiting-measurements",
  group: "measurement",
  title: "Onaylanmamış ataşmanlar",
  description: "Onayı bekleyen ve iade edilen ataşmanlar, iade nedenleriyle.",
  keywords: "ataşman onay kontrol iade bekleyen",
  source: `SELECT m.id AS id, m.code AS code, m.code_key AS code_sort, m.measured_on AS measured_on,
      m.contract_id AS contract_id, ${titleSql("k")} AS contract, l.code AS line, l.description AS description,
      m.qty AS qty, CASE WHEN k.kind = 'lump_sum' AND l.is_addition = 0 THEN '%' ELSE l.unit END AS unit,
      CASE WHEN s.id IS NULL THEN '' ELSE ${doerSql("s")} END AS subcontract, ${words("m.status", WAITING)} AS status, m.return_note AS note
    FROM construction_measurement m
    JOIN construction_contract k ON k.id = m.contract_id AND k.deleted_at IS NULL
    JOIN construction_contract_line l ON l.id = m.contract_line_id
    LEFT JOIN construction_contract s ON s.id = m.subcontract_id
    WHERE m.status <> 'approved' AND m.deleted_at IS NULL`,
  rowKey: "id",
  fields: ["code_sort"],
  columns: [
    { key: "code", label: "Ataşman no", kind: "code", sort: "code_sort" },
    { key: "measured_on", label: "Ölçü tarihi", kind: "date", sort: true },
    { key: "contract", label: "Sözleşme", kind: "text" },
    { key: "line", label: "Poz no", kind: "code" },
    { key: "description", label: "Tanım", kind: "text" },
    { key: "qty", label: "Miktar", kind: "quantity" },
    { key: "unit", label: "Birim", kind: "text" },
    { key: "subcontract", label: "İşi yapan", kind: "text" },
    { key: "status", label: "Durum", kind: "text" },
    { key: "note", label: "İade nedeni", kind: "text" },
  ],
  filters: [
    {
      key: "status",
      label: "Durum",
      type: "choice",
      column: "status",
      options: choices(WAITING),
    },
    {
      key: "period",
      label: "Ölçü tarihi",
      type: "dateRange",
      column: "measured_on",
    },
  ],
  sort: { key: "measured_on", direction: "asc" },
});

const revisionDifference = (
  world: ConstructionWorld,
  revisions: ReportFilter
): ReportDefinition => ({
  id: "revision-difference",
  group: "estimate",
  title: "Keşif revizyon farkı",
  description:
    "Bir revizyonun kendinden önceki revizyona göre poz poz miktar ve tutar farkı.",
  keywords: "keşif revizyon fark",
  source: (values) =>
    rowsAs(
      [
        "code",
        "sort",
        "description",
        "unit",
        "before_qty",
        "after_qty",
        "qty_difference",
        "before_amount",
        "after_amount",
        "amount_difference",
        "is_changed",
      ],
      compareRevision(world, asked(values, "revision")).map(
        ({ after, before, ...row }, sort) => ({
          code: row.code,
          sort,
          description: row.description,
          unit: row.unit,
          before_qty: before?.qty ?? 0,
          after_qty: after?.qty ?? 0,
          qty_difference: row.qtyDifference,
          before_amount: before?.amount ?? 0,
          after_amount: after?.amount ?? 0,
          amount_difference: row.amountDifference,
          is_changed:
            row.qtyDifference !== 0 || row.amountDifference !== 0 ? 1 : 0,
        })
      )
    ),
  rowKey: "code",
  fields: ["sort", "is_changed"],
  columns: [
    { key: "code", label: "Poz no", kind: "code", sort: "sort" },
    { key: "description", label: "Tanım", kind: "text" },
    { key: "unit", label: "Birim", kind: "text" },
    { key: "before_qty", label: "Önceki miktar", kind: "quantity" },
    { key: "after_qty", label: "Yeni miktar", kind: "quantity" },
    { key: "qty_difference", label: "Miktar farkı", kind: "quantity" },
    {
      key: "before_amount",
      label: "Önceki tutar",
      kind: "money",
      total: "sum",
      hidden: true,
    },
    {
      key: "after_amount",
      label: "Yeni tutar",
      kind: "money",
      total: "sum",
      hidden: true,
    },
    {
      key: "amount_difference",
      label: "Tutar farkı",
      kind: "money",
      total: "sum",
      sort: true,
    },
  ],
  filters: [
    revisions,
    {
      key: "is_changed",
      label: "Yalnız değişenler",
      type: "boolean",
      column: "is_changed",
      default: true,
    },
  ],
  sort: { key: "code", direction: "asc" },
});

const PART_KINDS = {
  material: "Malzeme",
  labour: "İşçilik",
  machine: "Makine",
  item: "Poz",
} as const;
const materials = (
  world: ConstructionWorld,
  estimates: ReportFilter
): ReportDefinition => ({
  id: "estimate-materials",
  group: "estimate",
  title: "Malzeme ihtiyacı",
  description:
    "Keşifteki analizli pozların gerektirdiği malzeme, işçilik ve makine; analizi olmayan pozlar girmez.",
  keywords: "malzeme ihtiyaç işçilik makine analiz",
  source: (values) =>
    rowsAs(
      ["id", "sort", "code", "description", "kind", "unit", "qty"],
      materialsOf(world, asked(values, "estimate")).rows.map(
        ({ kind, ...row }, sort) => ({
          ...row,
          sort,
          kind: PART_KINDS[kind as keyof typeof PART_KINDS],
        })
      )
    ),
  rowKey: "id",
  fields: ["sort"],
  columns: [
    { key: "code", label: "Poz ya da rayiç no", kind: "code", sort: "sort" },
    { key: "description", label: "Tanım", kind: "text" },
    { key: "kind", label: "Tür", kind: "text" },
    { key: "qty", label: "Miktar", kind: "quantity", sort: true },
    { key: "unit", label: "Birim", kind: "text" },
  ],
  filters: [
    estimates,
    {
      key: "kind",
      label: "Tür",
      type: "choice",
      column: "kind",
      options: choices(
        Object.values(PART_KINDS).map((label) => ({ value: label, label }))
      ),
    },
  ],
  sort: { key: "code", direction: "asc" },
});

/** The engine's reports (Raporlar): the screen, printout and Excel of each come from it. */
const constructionReports = (
  world: ConstructionWorld
): readonly ReportDefinition[] => {
  const all = contractChoices(world);
  const contract = (column?: string): ReportFilter =>
    ofOne("contract", "Sözleşme", all, column);
  return [
    paymentSummary(contract("contract_id")),
    lineProgress(world, contract()),
    deductions(contract("contract_id")),
    contractTotals(),
    subComparison(
      world,
      ofOne(
        "contract",
        "Ana sözleşme",
        contractChoices(world, "AND t.role = 'main'")
      )
    ),
    schedule(world, contract()),
    waitingMeasurements(),
    revisionDifference(
      world,
      ofOne(
        "revision",
        "Revizyon",
        estimateChoices(world, "AND parent_id IS NOT NULL")
      )
    ),
    materials(world, ofOne("estimate", "Keşif", estimateChoices(world))),
  ];
};

export { constructionReports, REPORT_GROUPS };
