import {
  defineConstructionProgram,
  MODULE_LIST,
  ATTACHMENT_RECORDS_CHANNEL,
} from "@handijitcom/engine-project-and-records";
import type { LedgerLine } from "@handijitcom/engine-project-and-records";
import { describe, expect, it } from "vitest";

import { four, openSite } from "../support/construction";
import type { Row, Site, Values } from "../support/construction";

const RECORD = "measurement.measurement";
const OWNER = "construction.measurement";

const lineOf = (site: Site, contract: Row, values: Values): Row =>
  site.add("contract.line", {
    contract: contract.id,
    group_name: "Duvar işleri",
    description: "Tuğla duvar",
    unit: "m²",
    ...values,
  });
/** A main contract with a wall of 500 m² and a subcontract that builds it. */
const openWalls = () => {
  const site = openSite();
  site.call("shell.day.start");
  const main = site.contract();
  const wall = lineOf(site, main, {
    code: "D.1",
    contract_qty: four(500),
    unit_price: four(800),
  });
  const sub = site.contract({
    name: "Duvar taşeronu",
    role: "subcontract",
    parent: main.id,
    contractor: site.firm("Usta Duvar", "subcontractor").id,
    is_public: false,
  });
  const subWall = lineOf(site, sub, {
    code: "D.1",
    contract_qty: four(400),
    unit_price: four(600),
  });
  return { site, main, wall, sub, subWall };
};
const measure = (
  site: Site,
  contract: Row,
  line: Row,
  values: Values = {}
): Row =>
  site.add(RECORD, {
    contract: contract.id,
    line: line.id,
    measured_on: "2026-05-20",
    ...values,
  });
const approve = (site: Site, ...rows: readonly Row[]) =>
  site.problem("measurement.review", {
    isApproved: true,
    ids: rows.map(({ id }) => id),
  });
const giveBack = (site: Site, { id }: Row, note = "Kapı düşülmemiş.") =>
  site.problem("measurement.review", { isApproved: false, ids: [id], note });
const ledger = (site: Site, { id }: Row, until = "2026-12-23"): LedgerLine[] =>
  site.call("ledger.build", { contract: id, until });
/** What the line was made of: before, now, altogether. */
const made = (site: Site, contract: Row, until?: string) =>
  ledger(site, contract, until).map(({ cum, period, prev }) => [
    prev,
    period,
    cum,
  ]);

describe("a measurement", () => {
  it("is what its lines come to, checked and then approved", () => {
    const { site, main, wall } = openWalls();
    const row = measure(site, main, wall);
    expect(row).toMatchObject({ code: "ATŞ-000001", status: "entered" });
    expect(site.problem("measurement.submit", { id: row.id })?.message).toBe(
      "ATŞ-000001: ölçüleri ya da miktarı yazın."
    );
    // 2 × 12,50 × 3,00 − 1 × 0,90 × 2,10 = 73,11
    site.call("quantity.save", {
      owner: { type: OWNER, id: row.id },
      lines: [
        { count: four(2), length: four(12.5), height: four(3) },
        { length: four(0.9), height: four(2.1), is_deduction: true },
      ],
    });
    expect(site.get(RECORD, row.id)).toMatchObject({
      qty: four(73.11),
      measure_count: 2,
      line_code: "D.1",
      contract_name: "Okul binası",
    });
    expect(
      site.changeProblem(RECORD, row, { qty: four(80) })?.fields[0]?.field
    ).toBe("qty");
    site.change(RECORD, row, { measured_on: "2026-05-19" });
    site.change(RECORD, row, { measured_on: "2026-05-20" });
    site.call("measurement.submit", { id: row.id });
    expect(site.refusal("measurement.submit", { id: row.id })).toBe(
      "WRONG_STATUS"
    );
    expect(made(site, main)).toEqual([[0, 0, 0]]);
    expect(approve(site, row)).toBeUndefined();
    expect(approve(site, row)?.code).toBe("WRONG_STATUS");
    expect(made(site, main)).toEqual([[0, four(73.11), four(73.11)]]);
    // Before its day the ledger does not have it.
    expect(made(site, main, "2026-05-19")).toEqual([[0, 0, 0]]);
    // Approved, it stays as it is.
    expect(site.unchanged(RECORD, row, { measured_on: "2026-05-21" })).toBe(
      "WRONG_STATUS"
    );
    expect(site.remove(RECORD, row)).toBe("WRONG_STATUS");
    expect(
      site.refusal("quantity.save", {
        owner: { type: OWNER, id: row.id },
        lines: [],
      })
    ).toBe("WRONG_STATUS");
  });

  it("is approved together with the measures typed for it, or not at all", () => {
    const { site, main, wall } = openWalls();
    const row = measure(site, main, wall, { qty: 0 });
    const lines = (length: number) => [{ count: four(1), length }];
    const kept = () => site.get(RECORD, row.id);
    // Nothing measured is nothing to approve: the lines are not kept either.
    expect(
      site.refusal("measurement.review", {
        isApproved: true,
        ids: [row.id],
        lines: lines(0),
      })
    ).toBe("INVALID");
    expect(kept()).toMatchObject({ measure_count: 0, status: "entered" });
    const other = measure(site, main, wall, { qty: four(3) });
    expect(
      site.refusal("measurement.review", {
        isApproved: true,
        ids: [row.id, other.id],
        lines: lines(four(4)),
      })
    ).toBe("INVALID");
    site.call("measurement.review", {
      isApproved: true,
      ids: [row.id],
      lines: lines(four(4)),
    });
    expect(kept()).toMatchObject({
      measure_count: 1,
      qty: four(4),
      status: "approved",
    });
    // One step: the undo takes the approval and the measures back together.
    site.engine().undo.undo();
    expect(kept()).toMatchObject({ measure_count: 0, status: "entered" });
  });

  it("goes back with the reason and comes again", () => {
    const { site, main, wall } = openWalls();
    const row = measure(site, main, wall, { qty: four(40) });
    expect(giveBack(site, row)?.code).toBe("WRONG_STATUS");
    site.call("measurement.submit", { id: row.id });
    expect(giveBack(site, row, " ")).toBeDefined();
    expect(giveBack(site, row)).toBeUndefined();
    expect(site.get(RECORD, row.id)).toMatchObject({
      status: "returned",
      return_note: "Kapı düşülmemiş.",
    });
    site.change(RECORD, row, { qty: four(38) });
    site.call("measurement.submit", { id: row.id });
    expect(site.get(RECORD, row.id)).toMatchObject({
      status: "in_review",
      return_note: null,
    });
    approve(site, row);
    // An approved one goes back too, until a payment has it.
    expect(giveBack(site, row)).toBeUndefined();
    expect(made(site, main)).toEqual([[0, 0, 0]]);
  });

  it("names what is wrong in it", () => {
    const { site, main, wall, sub, subWall } = openWalls();
    const wrong = (values: Values) =>
      site.problem(`${RECORD}:save`, {
        contract: main.id,
        line: wall.id,
        measured_on: "2026-05-20",
        ...values,
      })?.fields[0]?.field;
    expect(wrong({ line: subWall.id })).toBe("line");
    expect(wrong({ line: "yok" })).toBe("line");
    expect(wrong({ measured_on: "2026-02-28" })).toBe("measured_on");
    expect(wrong({ measured_on: "2026-12-24" })).toBe("measured_on");
    expect(wrong({ subcontract: main.id })).toBe("subcontract");
    const row = measure(site, main, wall);
    expect(
      site.changeProblem(RECORD, row, { contract: sub.id, line: subWall.id })
        ?.fields[0]?.field
    ).toBe("contract");
    expect(site.refusal("measurement.submit", { id: "yok" })).toBe("NOT_FOUND");
  });

  it("holds its contract and its line, and comes back with them", () => {
    const { site, main, wall, sub, subWall } = openWalls();
    const row = measure(site, main, wall, {
      qty: four(10),
      subcontract: sub.id,
    });
    expect(site.remove("contract.line", wall)).toBe("CONFLICT");
    expect(site.remove("contract.line", subWall)).toBe("CONFLICT");
    expect(site.remove("contract.contract", sub)).toBe("CONFLICT");
    expect(site.unchanged("contract.line", wall, { code: "D.2" })).toBe(
      "CONFLICT"
    );
    expect(
      site.unchanged("contract.line", subWall, { group_name: "Başka" })
    ).toBe("CONFLICT");
    // The main contract's group is only a heading.
    expect(
      site.unchanged("contract.line", wall, { contract_qty: four(510) })
    ).toBeUndefined();
    expect(site.remove(RECORD, row)).toBeUndefined();
    const restore = () => {
      const [{ version }] = site.read<{ version: number }>(
        "SELECT version FROM construction_measurement WHERE id = ?",
        row.id
      ) as [{ version: number }];
      return site.refusal(`${RECORD}:restore`, { id: row.id, version });
    };
    expect(restore()).toBeUndefined();
    expect(site.remove(RECORD, row)).toBeUndefined();
    expect(site.remove("contract.contract", sub)).toBeUndefined();
    expect(restore()).toBe("CONFLICT");
  });

  it("is found by its number and its item", () => {
    const { site, main, wall } = openWalls();
    const row = measure(site, main, wall, { qty: four(10) });
    for (const text of ["ATŞ-000001", "Tuğla"])
      expect(site.call("shell.search", { text })).toContainEqual(
        expect.objectContaining({ kind: "measurement", id: row.id })
      );
  });
});

describe("a correction", () => {
  it("takes off what was measured too much, never more than was made", () => {
    const { site, main, wall } = openWalls();
    const first = measure(site, main, wall, { qty: four(50) });
    approve(site, first);
    const less = measure(site, main, wall, { measured_on: "2026-06-20" });
    const off = (length: number): void => {
      site.call("quantity.save", {
        owner: { type: OWNER, id: less.id },
        lines: [{ length: four(length), is_deduction: true }],
      });
    };
    off(51);
    expect(approve(site, less)?.fields[0]?.field).toBe("qty");
    off(20);
    expect(approve(site, less)).toBeUndefined();
    expect(made(site, main)).toEqual([[0, four(30), four(30)]]);
    // Without the first one the line would be under nothing.
    expect(giveBack(site, first)?.code).toBe("CONFLICT");
    expect(site.get(RECORD, first.id)["status"]).toBe("approved");
  });
});

describe("a subcontractor's share", () => {
  it("is in both ledgers", () => {
    const { site, main, wall, sub, subWall } = openWalls();
    expect(site.call("measurement.context", { contract: main.id })).toEqual({
      lines: [expect.objectContaining({ code: "D.1", cum: 0 })],
      subcontracts: [
        { id: sub.id, name: "Usta Duvar · Duvar taşeronu", lines: [wall.id] },
      ],
    });
    approve(
      site,
      measure(site, main, wall, { qty: four(60), subcontract: sub.id }),
      measure(site, main, wall, { qty: four(25) }),
      measure(site, sub, subWall, { qty: four(5) })
    );
    expect(made(site, main)).toEqual([[0, four(85), four(85)]]);
    expect(made(site, sub)).toEqual([[0, four(65), four(65)]]);
    expect(
      ledger(site, main)[0]?.measurements.map(({ subcontract }) => subcontract)
    ).toEqual(["Usta Duvar", null]);
    // It is known by its firm wherever it is listed, looked for or counted.
    expect(
      site.list("measurement.measurement", { search: "usta duv" }).rows
    ).toContainEqual(
      expect.objectContaining({
        subcontract_name: "Usta Duvar",
        subcontract_work: "Duvar taşeronu",
      })
    );
    expect(site.call("shell.search", { text: "usta duv" })).toContainEqual(
      expect.objectContaining({
        kind: "contract",
        id: sub.id,
        title: "Usta Duvar · Duvar taşeronu",
      })
    );
    expect(
      ledger(site, sub)[0]?.measurements.map(({ subcontract }) => subcontract)
    ).toEqual([null, null]);
  });
});

describe("a lump sum", () => {
  it("is measured by the percent made until the day, which never goes back", () => {
    const site = openSite();
    site.call("shell.day.start");
    const lump = site.contract({ kind: "lump_sum" });
    const line = lineOf(site, lump, {
      code: "1",
      unit: "%",
      weight: 1_000_000,
    });
    const at = (measured_on: string, percent: number): Row =>
      measure(site, lump, line, { measured_on, qty: four(percent) });
    expect(
      site.problem(`${RECORD}:save`, {
        contract: lump.id,
        line: line.id,
        measured_on: "2026-05-20",
        qty: four(101),
      })?.fields[0]?.field
    ).toBe("qty");
    const none = measure(site, lump, line);
    expect(site.problem("measurement.submit", { id: none.id })?.message).toBe(
      "ATŞ-000001: gerçekleşme yüzdesini yazın."
    );
    expect(
      site.refusal("quantity.save", {
        owner: { type: OWNER, id: none.id },
        lines: [],
      })
    ).toBe("INVALID");
    // Given together, whichever is named first.
    expect(
      approve(site, at("2026-07-20", 62.5), at("2026-06-20", 40))
    ).toBeUndefined();
    expect(made(site, lump)).toEqual([[0, four(62.5), four(62.5)]]);
    expect(approve(site, at("2026-08-20", 60))?.message).toBe(
      "ATŞ-000004: 1 için %62,5 gerçekleşme onaylı; daha azı yazılamaz."
    );
    // An addition to it is paid by its quantity, and what is measured so stays so.
    const more = lineOf(site, lump, {
      code: "E.1",
      is_addition: true,
      unit_price: four(10),
    });
    const extra = measure(site, lump, more);
    site.call("quantity.save", {
      owner: { type: OWNER, id: extra.id },
      lines: [{ length: four(3) }],
    });
    expect(site.unchanged(RECORD, extra, { line: line.id })).toBe("CONFLICT");
  });
});

describe("a percent in the ledger", () => {
  it("stands as what each measurement added, so that the lines come to the period and to the payment", () => {
    const site = openSite();
    site.call("shell.day.start");
    const lump = site.contract({ kind: "lump_sum", amount: 20_000_000 });
    const line = lineOf(site, lump, {
      code: "1",
      unit: "%",
      weight: 1_000_000,
    });
    const at = (measured_on: string, percent: number): Row =>
      measure(site, lump, line, { measured_on, qty: four(percent) });
    const parts = () =>
      ledger(site, lump)[0]?.measurements.map(({ is_paid, part }) => [
        is_paid,
        part,
      ]);
    const rows = [at("2026-05-20", 25), at("2026-06-10", 60)];
    approve(site, ...rows, at("2026-06-20", 85));
    expect(made(site, lump)).toEqual([[0, four(85), four(85)]]);
    expect(parts()).toEqual([
      [false, four(25)],
      [false, four(35)],
      [false, four(25)],
    ]);
    const html = site
      .engine()
      .outputs.render({ output: "green-book", record: lump.id }).html;
    const cells = [
      ...html.matchAll(
        /<td>ATŞ-\d+<\/td>.*?<\/td><td><\/td><td class="num">(.*?)<\/td><td class="num">(.*?)<\/td><td class="num">(.*?)<\/td>/gu
      ),
    ].map(([, before, now, until]) => [before, now, until]);
    expect(cells).toEqual([
      ["–", "25", "25"],
      ["–", "35", "60"],
      ["–", "25", "85"],
    ]);
    const pay = (period_end: string): string => {
      const { id } = site.add("payment.payment", {
        contract: lump.id,
        period_end,
      });
      return id;
    };
    const figures = (id: string) => {
      const { lines, totals } = site.call<{
        lines: { prev: number; period: number; cum: number }[];
        totals: { a: number; e: number };
      }>("payment.sheet", { id });
      const [{ cum, period, prev } = { cum: 0, period: 0, prev: 0 }] = lines;
      return { prev, period, cum, a: totals.a, e: totals.e };
    };
    // 85 % of 200.000 TL, not the 170 % the measurements' own figures would come to.
    const first = pay("2026-06-30");
    expect(figures(first)).toEqual({
      prev: 0,
      period: four(85),
      cum: four(85),
      a: 17_000_000,
      e: 17_000_000,
    });
    site.call("payment.approve", { id: first, isDeductionsConfirmed: true });
    approve(site, at("2026-07-10", 90), at("2026-07-20", 100));
    expect(parts()).toEqual([
      [true, four(25)],
      [true, four(35)],
      [true, four(25)],
      [false, four(5)],
      [false, four(10)],
    ]);
    expect(figures(pay("2026-07-31"))).toEqual({
      prev: four(85),
      period: four(15),
      cum: four(100),
      a: 20_000_000,
      e: 3_000_000,
    });
  });
});

describe("the payments before", () => {
  it("are the ledger's earlier column", () => {
    const { site, main, wall } = openWalls();
    site.call("contract.importPriorCumulatives", {
      contract: main.id,
      no: 3,
      periodEnd: "2026-05-31",
      a: 9_600_000,
      b: 0,
      advance: 0,
      lines: [{ line: wall.id, done: four(120) }],
    });
    const row = measure(site, main, wall, { qty: four(30) });
    approve(site, row);
    expect(made(site, main)).toEqual([[four(120), four(30), four(150)]]);
    // Once a payment has it, it is among what was before and stays.
    const { id } = site.read<{ id: string }>(
      "SELECT id FROM construction_payment"
    )[0] as { id: string };
    site
      .engine()
      .data.db.prepare("UPDATE construction_measurement SET payment_id = ?")
      .run(id);
    expect(made(site, main)).toEqual([[four(120), 0, four(120)]]);
    expect(giveBack(site, row)?.code).toBe("WRONG_STATUS");
    const { html } = site
      .engine()
      .outputs.render({ output: "green-book", record: main.id });
    expect(html).toContain("ATŞ-000001");
  });
});

describe("the papers", () => {
  it("print a measurement with its measures, its pictures and its signatures", () => {
    const { site, main, wall, sub } = openWalls();
    site.change("contract.contract", main, { checked_by: "Selin Aydın" });
    const row = measure(site, main, wall, { subcontract: sub.id });
    site.call("quantity.save", {
      owner: { type: OWNER, id: row.id },
      lines: [
        {
          description: "Dış duvar",
          floor: "Zemin",
          axis: "A",
          length: four(10),
          height: four(3),
        },
        {
          description: "Kapı",
          length: four(1),
          formula: "BOY * 2",
          is_deduction: true,
        },
      ],
    });
    const print = (params?: Values) =>
      site.engine().outputs.render({
        output: "measurement-sheet",
        record: row.id,
        ...(params === undefined ? {} : { params }),
      });
    const { fileName, html, missing, title } = print({
      images: [{ title: "Kroki", image: "data:image/png;base64,iVBORw0KGgo=" }],
    });
    expect(missing).toEqual([]);
    expect(title).toBe("Ataşman föyü ATŞ-000001");
    expect(fileName).toMatchObject({
      document: "Ataşman föyü",
      detail: "ATŞ-000001",
    });
    for (const text of [
      "Zemin, A",
      "Kapı (BOY * 2)",
      "28",
      "Usta Duvar",
      "Selin Aydın",
      "Girildi",
      "KROKİLİ ATAŞMAN FÖYÜ",
      "KROKİ VE FOTOĞRAFLAR",
    ])
      expect(html).toContain(text);
    expect(html).not.toContain("elle çizilir");
    // None attached: the paper does not say that it has one, and leaves its place.
    const bare = print().html;
    expect(bare).toContain("ATAŞMAN FÖYÜ");
    expect(bare).not.toContain("KROKİLİ");
    expect(bare).not.toContain("KROKİ VE FOTOĞRAFLAR");
    expect(bare).toContain("buraya elle çizilir");
    const lump = site.contract({ kind: "lump_sum" });
    // A work with a unit of its own is still paid by its percent: no paper calls that a quantity.
    const all = lineOf(site, lump, {
      code: "1",
      unit: "m²",
      weight: 1_000_000,
    });
    const percent = measure(site, lump, all, { qty: four(50) });
    // It says all that is made until its day: the list has no amount for it.
    expect(site.get(RECORD, percent.id)["amount"]).toBeNull();
    const share = site.engine().outputs.render({
      output: "measurement-sheet",
      record: percent.id,
    }).html;
    expect(share).toContain("Bugüne kadar gerçekleşen");
    expect(share).not.toContain("elle çizilir");
    expect(share).toContain("<strong>%50</strong>");
    approve(site, percent);
    const book = site
      .engine()
      .outputs.render({ output: "green-book", record: lump.id });
    expect(book.missing).toEqual([]);
    expect(book.html).toContain('<td class="num">%100</td>');
    for (const paper of [share, book.html]) {
      expect(paper).not.toContain("50 m²");
      expect(paper).not.toContain("100 m²");
    }
    const { rows } = site
      .engine()
      .outputs.excel({ output: "green-book", record: lump.id }).tables[0] ?? {
      rows: [],
    };
    expect(rows.map((row) => row.slice(3))).toEqual([["%", 100, 0, 50, 50]]);
  });

  it("print the green ledger until a day, and write it to Excel", () => {
    const { site, main, wall } = openWalls();
    lineOf(site, main, { code: "D.9", unit_price: four(1) });
    approve(
      site,
      measure(site, main, wall, { qty: four(30) }),
      measure(site, main, wall, { measured_on: "2026-07-01", qty: four(12.5) })
    );
    const item = { output: "green-book", record: main.id };
    const all = site.engine().outputs.render(item);
    expect(all.missing).toEqual([]);
    expect(all.html).toContain("42,5");
    // Nothing was made of the other line.
    expect(all.html).not.toContain("D.9");
    const early = site.engine().outputs.render({
      ...item,
      params: { until: "2026-06-30" },
    });
    expect(early.html).toContain("30.06.2026");
    expect(early.html).not.toContain("ATŞ-000002");
    // Saved until an earlier day, it does not take the place of today's.
    expect(early.fileName).toEqual({
      of: main["name"],
      document: "Yeşil defter (metraj icmali)",
      detail: "SZL-000001 2026-06-30",
    });
    const { fileName, tables } = site.engine().outputs.excel(item);
    expect(fileName).toEqual(all.fileName);
    expect(tables[0]?.rows).toEqual([
      ["Duvar işleri", "D.1", "Tuğla duvar", "m²", 500, 0, 42.5, 42.5],
    ]);
  });
});

it("keeps files only in a program that has them", () => {
  const { answer } = openSite();
  expect(() => answer(ATTACHMENT_RECORDS_CHANNEL, {})).not.toThrow(/Unknown/);
  const plain = openSite({
    program: defineConstructionProgram({
      id: "az",
      name: "Az",
      glyph: "program-frame",
      modules: MODULE_LIST.filter((module) => module !== "attachments"),
    }),
  });
  expect(() => plain.answer(ATTACHMENT_RECORDS_CHANNEL, {})).toThrow(/Unknown/);
});
