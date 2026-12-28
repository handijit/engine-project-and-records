import { formatMoney } from "@handijitcom/app-kit";
import type { RecordServiceRow } from "@handijitcom/engine-kit";
import { CONTRACT } from "@handijitcom/engine-project-and-records";
import type { Today, TodayItem } from "@handijitcom/engine-project-and-records";

import { isOwedSql, titleSql } from "./firm";
import { openObjectionSql } from "./objection";
import { leftSql } from "./receipt";
import type { ConstructionWorld } from "./world";

/** A measurement waits this many days for its approval before it is told. */
const PATIENCE = 3;

const daysBetween = (from: string, to: string): number =>
  Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);

/** What waits: read out of the records at every opening, so nothing done stays on the list. */
const todayOf = ({ clock, data: { db }, record }: ConstructionWorld): Today => {
  const day = clock.today();
  const contracts = record(CONTRACT.id).list({
    search: "",
    filters: { status: ["active", "provisional_accepted"] },
    sort: { field: "code", direction: "asc" },
    offset: 0,
    limit: Number.MAX_SAFE_INTEGER,
  }).rows as readonly (RecordServiceRow & {
    readonly title: string;
    readonly status: string;
    readonly due_on: string | null;
    readonly is_payment_due: boolean;
    readonly last_payment: number | null;
  })[];
  const due = contracts
    .filter(({ is_payment_due }) => is_payment_due)
    .map(({ id, last_payment, title }): TodayItem => ({
      group: "due",
      id,
      title,
      text: `${String((last_payment ?? 0) + 1)}. hakedişin dönemi geldi`,
      tone: "warning",
    }));
  const late = contracts.flatMap(
    ({ due_on, id, status, title }): TodayItem[] =>
      status === "active" && due_on !== null && due_on < day
        ? [
            {
              group: "late",
              id,
              title,
              text: `İşin süresi ${String(daysBetween(due_on, day))} gün önce doldu`,
              tone: "danger",
            },
          ]
        : []
  );
  const payments = (
    db
      .prepare(
        `SELECT p.id AS id, p.no AS no, p.status AS status, ${titleSql("k")} AS name
          FROM construction_payment p JOIN construction_contract k ON k.id = p.contract_id
          WHERE p.status <> 'approved' AND p.deleted_at IS NULL AND k.deleted_at IS NULL
          ORDER BY p.status, p.period_end, k.code_key`
      )
      .all() as { id: string; no: number; status: string; name: string }[]
  ).map(({ id, name, no, status }): TodayItem => ({
    group: status === "draft" ? "draft" : "approval",
    id,
    title: name,
    text: `${String(no)}. hakediş ${status === "draft" ? "tamamlanmayı bekliyor" : "onay bekliyor"}`,
    tone: status === "draft" ? "info" : "warning",
  }));
  const unpaid = (
    db
      .prepare(
        `SELECT * FROM (SELECT p.id AS id, p.no AS no, p.approved_at AS since, ${titleSql("k")} AS name,
            ${isOwedSql("k")} AS is_owed, ${leftSql("p")} AS "left"
          FROM construction_payment p JOIN construction_contract k ON k.id = p.contract_id
          WHERE p.status = 'approved' AND p.deleted_at IS NULL AND k.deleted_at IS NULL)
          WHERE "left" > 0 ORDER BY since`
      )
      .all() as {
      id: string;
      no: number;
      name: string;
      is_owed: number;
      left: number;
    }[]
  ).map(({ id, is_owed, left, name, no }): TodayItem => ({
    group: is_owed === 1 ? "unpaid" : "unreceived",
    id,
    title: name,
    text: `${String(no)}. hakedişten ${formatMoney(left as never)} ${is_owed === 1 ? "ödenmedi" : "gelmedi"}`,
    tone: "info",
  }));
  const measurements = (
    db
      .prepare(
        `SELECT m.id AS id, m.code AS code, m.status AS status, m.return_note AS note,
            l.code AS line, l.description AS description, report_day(m.updated_at) AS since
          FROM construction_measurement m
          JOIN construction_contract k ON k.id = m.contract_id AND k.deleted_at IS NULL
            AND k.status IN ('active', 'provisional_accepted')
          JOIN construction_contract_line l ON l.id = m.contract_line_id
          WHERE m.status IN ('entered', 'in_review', 'returned') AND m.deleted_at IS NULL
          ORDER BY m.updated_at, m.code_key`
      )
      .all() as {
      id: string;
      code: string;
      status: string;
      note: string;
      line: string;
      description: string;
      since: string;
    }[]
  ).map(({ code, description, id, line, note, since, status }): TodayItem => {
    const title = `${code} · ${line} ${description}`;
    const days = daysBetween(since, day);
    return status === "returned"
      ? {
          group: "returned",
          id,
          title,
          text: note,
          tone: "danger",
        }
      : {
          group: "review",
          id,
          title,
          text:
            days > PATIENCE
              ? `${String(days)} gündür onay bekliyor`
              : "Onay bekliyor",
          tone: days > PATIENCE ? "danger" : "info",
        };
  });
  const objections = (
    db
      .prepare(
        `SELECT p.id AS id, p.no AS no, ${titleSql("k")} AS name, o.petition_on AS since
          FROM construction_objection o
          JOIN construction_payment p ON p.id = o.payment_id AND p.deleted_at IS NULL
          JOIN construction_contract k ON k.id = p.contract_id AND k.deleted_at IS NULL
          WHERE ${openObjectionSql("o")} ORDER BY o.petition_on`
      )
      .all() as { id: string; no: number; name: string; since: string }[]
  ).map(({ id, name, no, since }): TodayItem => ({
    group: "objection",
    id,
    title: name,
    text: `${String(no)}. hakedişe itiraz ${String(daysBetween(since, day))} gündür sonuç bekliyor`,
    tone: "info",
  }));
  const items = [
    ...late,
    ...payments,
    ...due,
    ...measurements,
    ...objections,
    ...unpaid,
  ];
  const count = (group: TodayItem["group"]): number =>
    items.filter((item) => item.group === group).length;
  const rank = { danger: 0, warning: 1, info: 2 } as const;
  return {
    day,
    figures: {
      due: count("due"),
      review: count("review"),
      returned: count("returned"),
      approval: count("approval") + count("draft"),
      unreceived: count("unreceived"),
    },
    items: items.toSorted((a, b) => rank[a.tone] - rank[b.tone]),
  };
};

export { todayOf };
