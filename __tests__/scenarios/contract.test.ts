import { describe, expect, it } from "vitest";

import { four, openSite } from "../support/construction";
import type { Row, Site, Values } from "../support/construction";

const line = (site: Site, contract: Row, values: Values): Row =>
  site.add("contract.line", {
    contract: contract.id,
    group_name: "Duvar işleri",
    description: "Tuğla duvar",
    unit: "m²",
    ...values,
  });
type Terms = {
  template: string;
  coefficients: object[];
  schedule: object[];
  weight: number;
};
const termsOf = (site: Site, { id }: Row): Terms =>
  site.call<Terms>("contract.terms", { contract: id });
const deductions = (site: Site, { id }: Row): Row[] =>
  site.list("contract.deduction", { filters: { contract: [id] } }).rows;
const open = (): Site => {
  const site = openSite();
  site.call("shell.day.start");
  return site;
};

describe("a contract", () => {
  it("is numbered, and its other side is the company when left empty", () => {
    const site = open();
    expect(site.contract({ extension_days: 30 })).toMatchObject({
      code: "SZL-000001",
      contractor: null,
      status: "active",
      due_on: "2027-03-30",
      vat_rate: 2_000,
    });
  });

  it("names what is missing in its terms", () => {
    const site = open();
    const missing = (values: Values) =>
      site
        .problem("contract.contract:save", {
          name: "İş",
          signed_on: "2026-03-01",
          amount: 100,
          ...values,
        })
        ?.fields.map(({ field }) => field);
    expect(missing({ is_public: true })).toEqual(["employer", "announced_on"]);
    expect(missing({ role: "subcontract" })).toEqual(["parent", "contractor"]);
    const { id: firm } = site.firm("Kaya Yapı");
    expect(
      missing({ employer: firm, contractor: firm, advance_amount: 5 })
    ).toEqual(["contractor", "advance_recovery_rate"]);
    expect(
      missing({
        employer: firm,
        price_escalation: true,
        escalation_b: null,
        end_on: "2026-02-01",
      })
    ).toEqual(["escalation_b", "base_index_month", "end_on"]);
    expect(
      missing({
        employer: firm,
        price_escalation: true,
        base_index_month: "yaz",
      })
    ).toEqual(["base_index_month"]);
    expect(
      site.contract({ price_escalation: true, base_index_month: "Ocak 2026" })
    ).toMatchObject({ base_index_month: "01.2026", escalation_b: 900_000 });
  });

  it("ties a subcontract to a main contract", () => {
    const site = open();
    const main = site.contract();
    expect(site.call("shell.search", { text: "okul" })).toMatchObject([
      { kind: "contract", id: main.id },
    ]);
    const firm = site.firm("Kaya Yapı", "subcontractor").id;
    const sub = (parent: Row, more: Values = {}) => ({
      role: "subcontract",
      parent: parent.id,
      contractor: firm,
      is_public: false,
      ...more,
    });
    const first = site.contract(sub(main));
    expect(
      site.problem("contract.contract:save", {
        name: "Alt taşeron",
        signed_on: "2026-03-01",
        amount: 100,
        ...sub(first),
      })?.fields[0]?.field
    ).toBe("parent");
    expect(
      site.unchanged("contract.contract", first, { parent: first.id })
    ).toBe("INVALID");
    // The main one stays while a subcontract hangs on it.
    expect(site.remove("contract.contract", main)).toBe("CONFLICT");
    expect(site.remove("contract.contract", first)).toBeUndefined();
    expect(site.remove("contract.contract", main)).toBeUndefined();
    const { version } = site.read<{ version: number }>(
      "SELECT version FROM construction_contract WHERE id = ?",
      first.id
    )[0] as { version: number };
    expect(
      site.refusal("contract.contract:restore", { id: first.id, version })
    ).toBe("CONFLICT");
    // The firms of a removed contract may go.
    expect(
      site.remove("party.account", { ...first, id: firm })
    ).toBeUndefined();
  });

  it("keeps its firms, and is closed by its acceptance", () => {
    const site = open();
    const contract = site.contract();
    const [firm] = site.list("party.account").rows;
    expect(firm).toMatchObject({ kind: "administration", contract_count: 1 });
    expect(site.remove("party.account", firm as Row)).toBe("CONFLICT");
    const status = (value: string, on: string) => ({
      contract: contract.id,
      status: value,
      on,
    });
    expect(
      site.refusal("contract.status", status("final_accepted", "2026-02-28"))
    ).toBe("INVALID");
    site.call("contract.status", status("final_accepted", "2027-05-01"));
    expect(site.get("contract.contract", contract.id)).toMatchObject({
      status: "final_accepted",
      status_on: "2027-05-01",
    });
    expect(site.unchanged("contract.contract", contract, { name: "X" })).toBe(
      "WRONG_STATUS"
    );
    expect(
      site.problem("contract.line:save", {
        contract: contract.id,
        group_name: "Duvar",
        code: "D.1",
      })?.code
    ).toBe("WRONG_STATUS");
    expect(site.refusal("contract.terms", { contract: "yok" })).toBe(
      "NOT_FOUND"
    );
  });
});

describe("a contract's lines", () => {
  it("are worked out by quantity and price, once in a group", () => {
    const site = open();
    const contract = site.contract();
    const wall = line(site, contract, {
      code: "D.1",
      contract_qty: four(100),
      unit_price: four(812.4),
    });
    expect(wall).toMatchObject({ amount: 8_124_000 });
    const again = { contract: contract.id, group_name: "duvar işleri" };
    expect(
      site.problem("contract.line:save", { ...again, code: "d.1" })?.code
    ).toBe("CONFLICT");
    // More of the same work beyond the contract stands apart.
    expect(
      line(site, contract, {
        code: "D.1",
        is_addition: true,
        contract_qty: four(5),
        unit_price: four(812.4),
      })
    ).toMatchObject({ amount: 406_200 });
    expect(site.get("contract.contract", contract.id)).toMatchObject({
      line_count: 2,
      line_total: 8_530_200,
    });
    for (const [field, value] of [
      ["kind", "lump_sum"],
      ["role", "subcontract"],
    ])
      expect(
        site.changeProblem("contract.contract", contract, {
          [field as string]: value,
          ...(field === "role"
            ? {
                parent: site.contract({ name: "Öteki" }).id,
                contractor: site.firm("Taş").id,
              }
            : {}),
        })?.fields[0]?.field
      ).toBe(field);
    const other = site.contract({ name: "Başka" });
    expect(site.unchanged("contract.line", wall, { contract: other.id })).toBe(
      "INVALID"
    );
    const gone = site.call<{ version: number }>("contract.line:remove", {
      id: wall.id,
      version: wall.version,
    });
    expect(
      site.call("contract.line:restore", {
        id: wall.id,
        version: gone.version,
      })
    ).toMatchObject({ code: "D.1" });
  });

  it("take their words from the price book or the main contract", () => {
    const site = open();
    const list = site.priceList();
    site.item(list, "D.1", 100);
    const main = site.contract();
    const known = { group_name: "Duvar işleri", contract_qty: four(1) };
    const wall = site.add("contract.line", {
      contract: main.id,
      code: "D.1",
      ...known,
    });
    expect(wall).toMatchObject({ description: "D.1 işi", unit: "m²" });
    const missing = (values: Values) =>
      site.problem("contract.line:save", {
        contract: main.id,
        code: "YOK",
        ...known,
        ...values,
      })?.fields[0]?.field;
    expect(missing({})).toBe("description");
    expect(missing({ description: "Bir iş" })).toBe("unit");
    const stone = line(site, main, {
      code: "T.1",
      description: "Taş duvar",
      unit: "m³",
    });
    const sub = site.contract({
      role: "subcontract",
      parent: main.id,
      contractor: site.firm("Taş", "subcontractor").id,
      is_public: false,
    });
    expect(
      site.add("contract.line", {
        contract: sub.id,
        code: "T.1",
        ...known,
        group_name: "Bizim iş",
      })
    ).toMatchObject({ description: "Taş duvar", unit: "m³" });
    expect(site.call("contract.sheet", { contract: main.id })).toMatchObject([
      { code: "D.1", is_addition: false },
      { code: "T.1" },
    ]);
    expect(site.remove("contract.line", stone)).toBe("CONFLICT");
  });

  it("are shares of a lump sum, counted again when its amount changes", () => {
    const site = open();
    const contract = site.contract({ kind: "lump_sum" });
    const group = (code: string, weight: number): Row =>
      site.add("contract.line", {
        contract: contract.id,
        group_name: "Kaba işler",
        code,
        description: "Kaba iş",
        weight,
      });
    const first = group("1", 400_000);
    const second = group("2", 350_000);
    expect(site.change("contract.line", second, { unit: null })).toMatchObject({
      unit: "%",
    });
    const extra = site.add("contract.line", {
      contract: contract.id,
      group_name: "Kaba işler",
      code: "E.1",
      description: "Ek iş",
      unit: "m²",
      contract_qty: four(2),
      unit_price: four(50),
      is_addition: true,
    });
    expect(first).toMatchObject({ unit: "%", amount: 400_000_000 });
    expect(termsOf(site, contract).weight).toBe(750_000);
    site.change("contract.contract", contract, { amount: 2_000_000_000 });
    expect(site.get("contract.line", first.id)).toMatchObject({
      amount: 800_000_000,
    });
    // More work is paid by its price, whatever the lump sum is.
    expect(site.get("contract.line", extra.id)).toMatchObject({
      amount: 10_000,
    });
  });
});

/** Confirms the rates as the first payment's approval does. */
const confirm = (site: Site, contract: Row): void => {
  site
    .engine()
    .data.db.prepare(
      "UPDATE construction_deduction_def SET confirmed_at = created_at WHERE contract_id = ?"
    )
    .run(contract.id);
};

describe("a contract's deductions", () => {
  it("come from its template, and wait for the user's approval", () => {
    const site = open();
    const contract = site.contract({
      kind: "lump_sum",
      advance_amount: 100_000_000,
      advance_recovery_rate: 1_500,
    });
    const { template } = termsOf(site, contract);
    expect(template).toBe("public_2025");
    const apply = () =>
      site.call("contract.applyDeductionTemplate", {
        contract: contract.id,
        template,
      });
    expect(apply()).toMatchObject({ added: 6 });
    // Once more adds nothing.
    expect(apply()).toMatchObject({ added: 0 });
    expect(deductions(site, contract)).toHaveLength(6);
    const offset = (): Row =>
      deductions(site, contract).find(
        ({ kind }) => kind === "advance_offset"
      ) as Row;
    expect(offset()).toMatchObject({ rate: 150_000, is_confirmed: false });
    confirm(site, contract);
    expect(site.remove("contract.deduction", offset())).toBe("CONFLICT");
    // A contract saved with the same terms leaves the approval as it is.
    site.change("contract.contract", contract, { contract_no: "2026/7" });
    expect(offset()).toMatchObject({ is_confirmed: true });
    // The rate of the offset is the contract's; a changed one is approved again.
    expect(
      site.changeProblem("contract.deduction", offset(), { rate: 200_000 })
        ?.fields[0]?.field
    ).toBe("rate");
    site.change("contract.contract", contract, {
      advance_recovery_rate: 2_000,
    });
    expect(offset()).toMatchObject({ rate: 200_000, is_confirmed: false });
    site.change("contract.contract", contract, {
      // An emptied amount is none.
      advance_amount: null,
      performance_bond_amount: null,
      extension_days: null,
      advance_recovery_rate: null,
    });
    expect(offset()).toBeUndefined();
    site.change("contract.contract", contract, {
      advance_amount: 5,
      advance_recovery_rate: 1_000,
    });
    expect(offset()).toMatchObject({ rate: 100_000 });
  });

  it("are the user's to change", () => {
    const site = open();
    const contract = site.contract();
    const sgk = site.add("contract.deduction", {
      contract: contract.id,
      kind: "sgk",
      label: "SGK borcu",
      base: "manual",
      rate: 5,
    });
    expect(sgk).toMatchObject({ rate: null, is_confirmed: false });
    confirm(site, contract);
    expect(
      site.change("contract.deduction", sgk, { label: "SGK prim borcu" })
    ).toMatchObject({ is_confirmed: true });
    expect(
      site.changeProblem("contract.deduction", sgk, { base: "vat" })?.fields
    ).toMatchObject([{ field: "rate" }]);
    expect(
      site.change("contract.deduction", sgk, { base: "vat", rate: 100 })
    ).toMatchObject({ is_confirmed: false });
    expect(
      site.problem("contract.deduction:save", {
        contract: contract.id,
        label: "SGK prim borcu",
        base: "manual",
      })?.code
    ).toBe("CONFLICT");
    expect(site.remove("contract.deduction", sgk)).toBeUndefined();
  });

  it("start from sets that are the user's", () => {
    const site = open();
    // Given once: a removed row does not come back the next day.
    const rows = () =>
      site.list("contract.deduction-template", {
        filters: { template: ["private"] },
      }).rows;
    const [first] = rows();
    expect(rows()).toHaveLength(2);
    site.remove("contract.deduction-template", first as Row);
    site.call("shell.day.start");
    expect(rows()).toHaveLength(1);
    const own = {
      template: "private",
      label: "Teminat kesintisi",
      base: "this_payment",
      rate: 50_000,
    };
    const added = site.add("contract.deduction-template", own);
    expect(site.refusal("contract.deduction-template:save", own)).toBe(
      "CONFLICT"
    );
    expect(
      site.change("contract.deduction-template", added, { base: "manual" })
    ).toMatchObject({ rate: null });
    // Two of the kind "other" are two deductions.
    site.add("contract.deduction-template", { ...own, label: "Yemek bedeli" });
    const contract = site.contract({ is_public: false });
    site.call("contract.applyDeductionTemplate", {
      contract: contract.id,
      template: "private",
    });
    const apply = () =>
      site.call("contract.applyDeductionTemplate", {
        contract: contract.id,
        template: "private",
      });
    site.add("contract.deduction-template", { ...own, label: "Su bedeli" });
    expect(apply()).toEqual({ added: 1 });
    expect(deductions(site, contract).map(({ label }) => label)).toEqual(
      expect.arrayContaining(["Teminat kesintisi", "Yemek bedeli", "Su bedeli"])
    );
  });
});

describe("the escalation and the schedule", () => {
  it("have coefficients that come to one", () => {
    const site = open();
    const contract = site.contract().id;
    const save = (...rows: [string, number][]) =>
      site.problem("contract.saveCoefficients", {
        contract,
        rows: rows.map(([symbol, coef]) => ({
          symbol,
          coef,
          index_name: "İşçilik",
        })),
      });
    expect(save(["a", 400_000], ["b1", 600_000])).toBeUndefined();
    expect(save(["a", 400_000], ["b1", 599_999])?.fields[0]?.field).toBe(
      "rows"
    );
    expect(save(["a", 400_000], ["a", 600_000])?.fields[0]?.field).toBe(
      "rows.1.symbol"
    );
    expect(termsOf(site, { id: contract } as Row).coefficients).toEqual([
      { symbol: "a", index_name: "İşçilik", coef: 400_000 },
      { symbol: "b1", index_name: "İşçilik", coef: 600_000 },
    ]);
    expect(save()).toBeUndefined();
  });

  it("plan each month once", () => {
    const site = open();
    const contract = site.contract().id;
    const save = (...months: string[]) =>
      site.problem("contract.saveSchedule", {
        contract,
        rows: months.map((month) => ({ month, planned_amount: 5 })),
      });
    expect(save("2026-04", "2026-03")).toBeUndefined();
    expect(save("2026-04", "2026-04")?.fields[0]?.field).toBe("rows.1.month");
    expect(termsOf(site, { id: contract } as Row).schedule).toEqual([
      { month: "2026-03", planned_amount: 5 },
      { month: "2026-04", planned_amount: 5 },
    ]);
  });
});

describe("the payments made before the program", () => {
  /** Two works: 100 m² at 812,40 and 10 m³ at 3.925,80. */
  const openPrior = (more: Values = {}) => {
    const site = open();
    const contract = site.contract({
      advance_amount: 1_000_000,
      advance_recovery_rate: 1_000,
      ...more,
    });
    const wall = line(site, contract, {
      code: "D.1",
      contract_qty: four(100),
      unit_price: four(812.4),
    });
    const beam = line(site, contract, {
      code: "B.1",
      contract_qty: four(10),
      unit_price: four(3_925.8),
    });
    const bring = (values: Values = {}) =>
      site.problem("contract.importPriorCumulatives", {
        contract: contract.id,
        no: 4,
        periodEnd: "2026-06-30",
        // 40 × 812,40 + 2,5 × 3.925,80 = 32.496,00 + 9.814,50
        a: 4_231_050,
        b: 100_000,
        advance: 423_105,
        lines: [
          { line: wall.id, done: four(40) },
          { line: beam.id, done: four(2.5) },
        ],
        ...values,
      });
    return { ...site, contract, wall, beam, bring };
  };

  it("are one approved payment the next one goes on from", () => {
    const site = openPrior();
    const { beam, bring, contract, wall } = site;
    expect(site.call("contract.opening", { contract: contract.id })).toBeNull();
    expect(bring({ a: 4_231_053 })).toMatchObject({
      details: { total: 4_231_050, difference: -3 },
    });
    // Each line may be off by its own rounding.
    expect(bring({ a: 4_231_052 })).toBeUndefined();
    expect(
      site.call("contract.opening", { contract: contract.id })
    ).toMatchObject({ no: 4, a: 4_231_052, b: 100_000, advance: 423_105 });
    expect(
      site.read(
        "SELECT c_amount, status, is_opening FROM construction_payment WHERE deleted_at IS NULL"
      )
    ).toEqual([{ c_amount: 4_331_052, status: "approved", is_opening: 1 }]);
    expect(site.get("contract.contract", contract.id)).toMatchObject({
      done_amount: 4_231_052,
      last_payment: 4,
    });
    expect(bring()?.code).toBe("CONFLICT");
    // What was paid keeps its price and its line.
    expect(
      site.unchanged("contract.line", wall, { unit_price: four(900) })
    ).toBe("CONFLICT");
    expect(
      site.unchanged("contract.line", wall, { contract_qty: four(120) })
    ).toBeUndefined();
    expect(site.remove("contract.line", beam)).toBe("CONFLICT");
    expect(site.remove("contract.contract", contract)).toBe("CONFLICT");
    expect(
      site.changeProblem("contract.contract", contract, { advance_amount: 1 })
        ?.fields[0]?.field
    ).toBe("advance_amount");
  });

  it("are refused when they cannot be", () => {
    const { bring, contract, ...site } = openPrior();
    expect(bring({ advance: 1_000_001 })?.fields[0]?.field).toBe("advance");
    expect(bring({ lines: [{ line: "yok", done: 5 }] })?.code).toBe(
      "NOT_FOUND"
    );
    expect(
      site.refusal("contract.removeOpening", { contract: contract.id })
    ).toBe("NOT_FOUND");
  });

  it("are taken back until the next payment", () => {
    const { bring, contract, ...site } = openPrior();
    bring({ advance: 0 });
    site.call("contract.removeOpening", { contract: contract.id });
    expect(site.call("contract.opening", { contract: contract.id })).toBeNull();
    expect(bring()).toBeUndefined();
    site
      .engine()
      .data.db.prepare(
        `INSERT INTO construction_payment (id, created_at, updated_at, contract_id, no, kind,
          period_end, a_amount, b_amount, c_amount, d_amount, e_amount, f_amount, g_amount,
          h_amount, payable_amount, status)
          VALUES ('00000000-0000-7000-8000-000000000005', '', '', ?, 5, 'interim', '2026-07-31', 0, 0, 0, 0, 0, 0, 0, 0, 0, 'draft')`
      )
      .run(contract.id);
    expect(
      site.refusal("contract.removeOpening", { contract: contract.id })
    ).toBe("CONFLICT");
  });

  it("are percents of a lump sum, whose amount then stays", () => {
    const site = open();
    const contract = site.contract({ kind: "lump_sum" });
    const group = site.add("contract.line", {
      contract: contract.id,
      group_name: "Kaba işler",
      code: "1",
      description: "Kaba iş",
      weight: 1_000_000,
    });
    const bring = (done: number, a: number) =>
      site.problem("contract.importPriorCumulatives", {
        contract: contract.id,
        no: 1,
        periodEnd: "2026-06-30",
        a,
        b: 0,
        advance: 0,
        lines: [{ line: group.id, done }],
      });
    expect(bring(1_000_001, 0)?.fields[0]?.field).toBe(`lines.${group.id}`);
    expect(bring(four(12.5), 125_000_000)).toBeUndefined();
    expect(
      site.changeProblem("contract.contract", contract, { amount: 5 })
        ?.fields[0]?.field
    ).toBe("amount");
  });
});

describe("a contract opened whole", () => {
  const openEstimate = (kind: string) => {
    const site = open();
    const list = site.priceList();
    site.item(list, "D.1", 100);
    site.item(list, "S.1", 50);
    const estimate = site.add("estimate.estimate", {
      name: "Okul",
      price_list: list.id,
    });
    const works = (...rows: [string, string, number][]) => {
      for (const [group_name, code, qty] of rows)
        site.add("estimate.line", {
          estimate: estimate.id,
          group_name,
          code,
          qty: four(qty),
        });
    };
    const values: Values = {
      name: "Okul binası",
      kind,
      employer: site.firm("İdare", "administration").id,
      signed_on: "2026-03-01",
      amount: 100_000_000,
    };
    /** What a contract out of the estimate is opened with. */
    const asked = (more: Values = {}, template = "private"): Values => ({
      contract: { ...values, ...more },
      estimate: estimate.id,
      template,
    });
    const status = () => site.get("estimate.estimate", estimate.id)["status"];
    return { site, estimate, works, asked, status };
  };
  const linesOf = (site: Site, { id }: Row): Row[] =>
    site.list("contract.line", {
      filters: { contract: [id] },
      sort: { field: "code", direction: "asc" },
    }).rows;

  it("has the estimate's works and the template's deductions, in one step", () => {
    const { site, works, asked, status } = openEstimate("unit_price");
    works(["Duvar", "D.1", 3], ["Sıva", "S.1", 2]);
    const contract = site.call<Row>("contract.open", asked());
    expect(contract).toMatchObject({ code: "SZL-000001", line_count: 2 });
    expect(linesOf(site, contract)).toMatchObject([
      { code: "D.1", contract_qty: four(3), amount: 30_000 },
      { code: "S.1", contract_qty: four(2), amount: 10_000 },
    ]);
    expect(deductions(site, contract).length).toBeGreaterThan(0);
    expect(status()).toBe("transferred");
    const removed = site.call<{ version: number }>("contract.contract:remove", {
      id: contract.id,
      version: site.get("contract.contract", contract.id).version,
    });
    expect(status()).toBe("draft");
    site.call("contract.contract:restore", {
      id: contract.id,
      version: removed.version,
    });
    expect(status()).toBe("transferred");
  });

  it("is opened bare when its works and its deductions are written later", () => {
    const { site, asked, status } = openEstimate("unit_price");
    const { contract: values } = asked();
    const contract = site.call<Row>("contract.open", { contract: values });
    expect(contract).toMatchObject({ code: "SZL-000001", line_count: 0 });
    expect(linesOf(site, contract)).toEqual([]);
    expect(deductions(site, contract)).toEqual([]);
    expect(status()).toBe("draft");
  });

  it("is taken back whole", () => {
    const { site, works, asked, status } = openEstimate("unit_price");
    works(["Duvar", "D.1", 3]);
    site.call("contract.open", asked());
    site.engine().undo.undo();
    expect(site.list("contract.contract").total).toBe(0);
    expect(status()).toBe("draft");
  });

  it("is not opened at all when a part of it is refused", () => {
    const { site, works, asked, status } = openEstimate("unit_price");
    const none = () => {
      expect(site.list("contract.contract").total).toBe(0);
      expect(site.list("contract.deduction").total).toBe(0);
      expect(status()).toBe("draft");
    };
    // An estimate without works, then a contract without its amount.
    expect(site.problem("contract.open", asked())?.code).toBe("INVALID");
    none();
    works(["Duvar", "D.1", 3]);
    expect(
      site.problem("contract.open", asked({ amount: null }))?.fields[0]?.field
    ).toBe("amount");
    none();
    // The estimate's works go into one contract only.
    site.call("contract.open", asked());
    expect(site.problem("contract.open", asked())?.code).toBe("WRONG_STATUS");
    expect(site.list("contract.contract").total).toBe(1);
  });

  it("ties a subcontract's works to the main contract's", () => {
    const { site, works, asked } = openEstimate("unit_price");
    const main = site.contract();
    line(site, main, { code: "D.1", group_name: "Duvar" });
    works(["Duvar", "D.1", 3], ["Sıva", "S.1", 2]);
    const sub = site.call<Row>(
      "contract.open",
      asked({
        role: "subcontract",
        parent: main.id,
        employer: null,
        contractor: site.firm("Taş", "subcontractor").id,
      })
    );
    expect(
      site.read(
        `SELECT l.code, p.contract_id AS above FROM construction_contract_line l
          LEFT JOIN construction_contract_line p ON p.id = l.parent_line_id
          WHERE l.contract_id = ? ORDER BY l.code`,
        sub.id
      )
    ).toEqual([
      { code: "D.1", above: main.id },
      { code: "S.1", above: null },
    ]);
  });

  it("gives a lump sum the shares of its work groups", () => {
    const { site, works, asked } = openEstimate("lump_sum");
    // 300,00 and 100,00: %75 and %25.
    works(["Duvar", "D.1", 3], ["Sıva", "S.1", 2]);
    const contract = site.call<Row>("contract.open", asked());
    expect(linesOf(site, contract)).toMatchObject([
      { code: "1", description: "Duvar", weight: 750_000 },
      { code: "2", description: "Sıva", weight: 250_000 },
    ]);
  });
});
