import type { SampleScript } from "@handijitcom/engine-kit/sqlite";
import {
  dayAfter,
  MEASUREMENT_TARGET,
} from "@handijitcom/engine-project-and-records";
import type { ContractLine } from "@handijitcom/engine-project-and-records";

/** A measure: what, where, count, length, width, height; a deduction last. */
type Measure = readonly [
  description: string,
  floor: string,
  count: number | null,
  length: number | null,
  width: number | null,
  height: number | null,
  isDeduction?: true,
];
/** The work of a month: how many months ago, the item, its quantity or its measures. */
type Work = readonly [
  ago: number,
  code: string,
  done: number | readonly Measure[],
];

/** The frame of one floor: its columns, its slab and the stairs' opening. */
const frame = (floor: string, height: number): readonly Measure[] => [
  ["Kolonlar", floor, 32, 0.6, 0.4, height],
  ["Döşeme", floor, 1, 42, 18, 0.15],
  ["Merdiven boşluğu", floor, 1, 6, 3.2, 0.15, true],
];
const forms = (floor: string, height: number): readonly Measure[] => [
  ["Kolon kalıbı", floor, 32, 2, null, height],
  ["Döşeme kalıbı", floor, 1, 42, 18, null],
  ["Merdiven boşluğu", floor, 1, 6, 3.2, null, true],
];
const outerWall = (floor: string): readonly Measure[] => [
  ["Dış duvar", floor, 1, 120, null, 3],
  ["Pencere", floor, 24, 1.8, null, 1.6, true],
];
const innerWall = (floor: string): readonly Measure[] => [
  ["Bölme duvar", floor, 1, 186, null, 3],
  ["Kapı", floor, 18, 0.9, null, 2.1, true],
];

/** What was made on the school month by month: the ground first, the frame, then the walls. */
const WORKS: readonly Work[] = [
  [6, "ÖR.01.002", [["Temel çukuru, A–D aksı", "Temel", 1, 44, 12, 1.8]]],
  [6, "ÖR.01.002", [["Temel çukuru, D–F aksı", "Temel", 1, 44, 8, 1.8]]],
  [6, "ÖR.01.003", 880],
  [6, "ÖR.01.004", 1_200],
  [6, "ÖR.01.006", [["Temel altı", "Temel", 1, 43, 19, 0.2]]],
  [5, "ÖR.01.004", 384],
  [5, "ÖR.02.001", [["Grobeton", "Temel", 1, 43, 19, 0.1]]],
  [5, "ÖR.02.008", 28.4],
  [5, "ÖR.02.002", [["Radye temel", "Temel", 1, 42, 18, 0.6]]],
  [4, "ÖR.02.004", forms("Zemin", 3.4)],
  [4, "ÖR.02.006", 2_268],
  [4, "ÖR.02.007", 13.1],
  [4, "ÖR.02.008", 11.6],
  [4, "ÖR.02.002", frame("Zemin", 3.4)],
  [3, "ÖR.02.004", forms("1. kat", 3.2)],
  [3, "ÖR.02.006", 2_268],
  [3, "ÖR.02.007", 12.7],
  [3, "ÖR.02.008", 10.9],
  [3, "ÖR.02.002", frame("1. kat", 3.2)],
  [2, "ÖR.02.004", forms("2. kat", 3.2)],
  [2, "ÖR.02.006", 2_268],
  [2, "ÖR.02.007", 12.4],
  [2, "ÖR.02.008", 9.8],
  [2, "ÖR.02.002", frame("2. kat", 3.2)],
  [2, "ÖR.03.002", outerWall("Zemin")],
  [2, "ÖR.03.001", innerWall("Zemin")],
  [2, "ÖR.10.001", 96],
  [1, "ÖR.04.001", 798],
  [1, "ÖR.04.003", 418],
  [1, "ÖR.03.002", outerWall("1. kat")],
  [1, "ÖR.03.001", innerWall("1. kat")],
  [1, "ÖR.05.001", 1_180],
  [1, "ÖR.08.001", 165],
  [1, "ÖR.10.001", 102],
];

/** The last days' work, each where it stands on its way to the approval. */
const NOW: readonly (readonly [
  state: "entered" | "in_review" | "returned",
  code: string,
  done: number | readonly Measure[],
])[] = [
  ["in_review", "ÖR.03.002", outerWall("2. kat")],
  ["in_review", "ÖR.03.001", innerWall("2. kat")],
  ["in_review", "ÖR.04.002", 520],
  ["returned", "ÖR.05.001", 940],
  ["entered", "ÖR.05.003", 660],
  ["entered", "ÖR.08.002", 88],
];

/** The electrician's stages by their percents, month by month. */
const STAGES = [
  [3, "1", 25],
  [2, "1", 60],
  [1, "1", 85],
  [2, "2", 15],
  [1, "2", 30],
] as const;

const four = (value: number): number => Math.round(value * 10_000);
const size = (value: number | null): number | null =>
  value === null ? null : four(value);

/** The site's measurements: seven months of the main contract's, and the electrician's own. */
const sampleMeasurements = (
  call: Parameters<SampleScript>[0],
  {
    dayOf,
    electric,
    main,
    today,
    walls,
  }: {
    readonly today: string;
    /** A day of the month so many months ago. */
    readonly dayOf: (ago: number, day: number) => string;
    readonly main: string;
    readonly walls: { readonly id: string; readonly codes: readonly string[] };
    readonly electric: string;
  }
): void => {
  const linesOf = (contract: string): ReadonlyMap<string, string> =>
    new Map(
      (
        call("contract.sheet", { contract }) as readonly Pick<
          ContractLine,
          "code" | "id"
        >[]
      ).map(({ code, id }) => [code, id])
    );
  const add = (
    contract: string,
    line: string | undefined,
    measured_on: string,
    done: number | readonly Measure[],
    more: object = {}
  ): string => {
    const { id } = (
      call("measurement.measurement:save", {
        contract,
        line,
        measured_on,
        ...(typeof done === "number" ? { qty: four(done) } : {}),
        ...more,
      }) as { row: { id: string } }
    ).row;
    if (typeof done !== "number")
      call("quantity.save", {
        owner: { type: MEASUREMENT_TARGET, id },
        lines: done.map(
          ([description, floor, count, length, width, height, off]) => ({
            description,
            floor,
            count: size(count),
            length: size(length),
            width: size(width),
            height: size(height),
            is_deduction: off === true,
          })
        ),
      });
    return id;
  };
  const own = linesOf(main);
  const taker = (code: string): object =>
    walls.codes.includes(code) ? { subcontract: walls.id } : {};
  const approved = WORKS.map(([ago, code, done], index) =>
    add(main, own.get(code), dayOf(ago, 18 + (index % 9)), done, taker(code))
  );
  const stages = linesOf(electric);
  approved.push(
    ...STAGES.map(([ago, code, percent]) =>
      add(electric, stages.get(code), dayOf(ago, 25), percent)
    )
  );
  call("measurement.review", { isApproved: true, ids: approved });
  NOW.forEach(([state, code, done], index) => {
    const id = add(
      main,
      own.get(code),
      dayAfter(today, index - NOW.length),
      done,
      taker(code)
    );
    if (state !== "entered") call("measurement.submit", { id });
    if (state === "returned")
      call("measurement.review", {
        isApproved: false,
        ids: [id],
        note: "2. kat merdiven duvarı iki kez ölçülmüş; düzeltip yeniden gönderin.",
      });
  });
};

export { sampleMeasurements };
