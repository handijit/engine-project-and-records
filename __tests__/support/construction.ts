import type { TableDefinition } from "@handijitcom/data";
import { createStore } from "@handijitcom/data/sqlite";
import { CONSTRUCTION_TABLES } from "@handijitcom/engine-project-and-records/sqlite";
import type { ConstructionWorld } from "@handijitcom/engine-project-and-records/sqlite";
import { createTestWorld } from "@handijitcom/engine-project-and-records/testing";
import type { TestWorldOptions } from "@handijitcom/engine-project-and-records/testing";
import { onTestFinished } from "vitest";

type Values = Readonly<Record<string, unknown>>;
type Row = Values & { readonly id: string; readonly version: number };

/** A refusal as a screen gets it. */
type Problem = {
  readonly code: string;
  readonly message: string;
  readonly fields: readonly {
    readonly field: string;
    readonly message: string;
  }[];
};

/** A unit price, a quantity: ten-thousandths. */
const four = (value: number): number => Math.round(value * 10_000);

/** A company to test: the engine over a file on 23 December 2026 and short ways to its records. */
const openSite = (options: TestWorldOptions = {}) => {
  const clock = { now: Date.parse("2026-12-23T09:00:00Z") };
  let engine: ConstructionWorld | undefined;
  const world = createTestWorld({
    now: () => clock.now++,
    ...options,
    sector: {
      ...options.sector,
      operations: (opened) => {
        engine = opened;
        return options.sector?.operations?.(opened) ?? {};
      },
    },
  });
  onTestFinished(world.close);
  const { call } = world;
  const add = (channel: string, values: Values): Row =>
    call<Row>(`${channel}:save`, values);
  const get = (channel: string, id: string): Row =>
    call<Row>(`${channel}:get`, id);
  const changing = (channel: string, { id }: Row, values: Values): Values => ({
    id,
    version: get(channel, id).version,
    ...values,
  });
  /** What an operation is refused with; undefined when it is not. */
  const problem = (channel: string, input: Values): Problem | undefined => {
    const given = world.answer<(Problem & { ok?: boolean }) | null>(
      channel,
      input
    );
    return given?.ok === false ? given : undefined;
  };
  return {
    ...world,
    clock,
    problem,
    /** The same for a change of a record. */
    changeProblem: (channel: string, row: Row, values: Values) =>
      problem(`${channel}:save`, changing(channel, row, values)),
    add,
    get,
    change: (channel: string, row: Row, values: Values): Row =>
      add(channel, changing(channel, row, values)),
    /** Why a change is refused; undefined when it is not. */
    unchanged: (channel: string, row: Row, values: Values) =>
      world.refusal(`${channel}:save`, changing(channel, row, values)),
    list: (channel: string, query: Values = {}) =>
      call<{ rows: Row[]; total: number }>(`${channel}:list`, query),
    /** Removes a record; answers why it is refused. */
    remove: (channel: string, row: Row) =>
      world.refusal(`${channel}:remove`, {
        id: row.id,
        version: get(channel, row.id).version,
      }),
    /** Removes a row of a table past every service, as an undo would. */
    touch: (table: string, id: string, version: number): void => {
      const { data } = engine as ConstructionWorld;
      const of = CONSTRUCTION_TABLES.find(({ name }) => name === table);
      createStore(data, of as TableDefinition).remove(id, version);
    },
    /** The open file's services. */
    engine: () => engine as ConstructionWorld,
    priceList: (more: Values = {}): Row =>
      add("pricebook.price-list", {
        source: "Deneme Kurumu",
        year: 2026,
        kind: "private",
        ...more,
      }),
    firm: (name: string, kind = "administration"): Row =>
      add("party.account", { name, kind }),
    /** A public contract of 10.000.000 TL with its administration. */
    contract: (more: Values = {}): Row =>
      add("contract.contract", {
        name: "Okul binası",
        ...("employer" in more || more["role"] === "subcontract"
          ? {}
          : { employer: add("party.account", { name: "İdare" }).id }),
        is_public: true,
        announced_on: "2026-01-10",
        signed_on: "2026-03-01",
        end_on: "2027-02-28",
        amount: 1_000_000_000,
        ...more,
      }),
    item: (list: Row, code: string, price: number, more: Values = {}): Row =>
      add("pricebook.item", {
        price_list: list.id,
        code,
        description: `${code} işi`,
        unit: "m²",
        unit_price: four(price),
        ...more,
      }),
  };
};

type Site = ReturnType<typeof openSite>;

export type { Row, Site, Values };
export { four, openSite };
