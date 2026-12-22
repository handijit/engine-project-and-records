/** A measure of the sample: what, where, count, length, width, height; a deduction last. */
type SampleMeasure = readonly [
  description: string,
  floor: string,
  count: number | null,
  length: number | null,
  width: number | null,
  height: number | null,
  isDeduction?: true,
];
/** A line of the sample estimate: its group, its item, its quantity or its measures. */
type SampleLine = readonly [
  group: string,
  code: string,
  qty: number | readonly SampleMeasure[],
];

const GROUND = "Hafriyat ve zemin işleri";
const CONCRETE = "Betonarme işleri";
const WALLS = "Duvar işleri";
const ROOF = "Çatı ve yalıtım işleri";
const FINISH = "Sıva, şap ve kaplama işleri";
const JOINERY = "Doğrama ve cam işleri";
const PAINT = "Boya ve badana işleri";
const PLUMBING = "Sıhhi tesisat işleri";
const HEATING = "Isıtma ve havalandırma işleri";
const ELECTRIC = "Elektrik işleri";
const OUTSIDE = "Çevre düzenleme işleri";

/** The sample's school: a building of 42 by 18 metres with three floors. */
const SAMPLE_ESTIMATE: readonly SampleLine[] = [
  [GROUND, "ÖR.01.002", [["Temel çukuru", "Temel", 1, 44, 20, 1.8]]],
  [GROUND, "ÖR.01.003", 880],
  [GROUND, "ÖR.01.004", 1_584],
  [GROUND, "ÖR.01.006", [["Temel altı", "Temel", 1, 43, 19, 0.2]]],
  [CONCRETE, "ÖR.02.001", [["Grobeton", "Temel", 1, 43, 19, 0.1]]],
  [
    CONCRETE,
    "ÖR.02.002",
    [
      ["Radye temel", "Temel", 1, 42, 18, 0.6],
      ["Kolonlar", "Zemin", 32, 0.6, 0.4, 3.4],
      ["Kolonlar", "1. ve 2. kat", 64, 0.6, 0.4, 3.2],
      ["Döşemeler", "Bütün katlar", 3, 42, 18, 0.15],
      ["Merdiven boşluğu", "Bütün katlar", 3, 6, 3.2, 0.15, true],
    ],
  ],
  [
    CONCRETE,
    "ÖR.02.004",
    [
      ["Kolon kalıbı", "Zemin", 32, 2, null, 3.4],
      ["Kolon kalıbı", "1. ve 2. kat", 64, 2, null, 3.2],
      ["Döşeme kalıbı", "Bütün katlar", 3, 42, 18, null],
      ["Merdiven boşluğu", "Bütün katlar", 3, 6, 3.2, null, true],
    ],
  ],
  [CONCRETE, "ÖR.02.006", 6_804],
  [CONCRETE, "ÖR.02.007", 38.6],
  [CONCRETE, "ÖR.02.008", 61.2],
  [
    WALLS,
    "ÖR.03.002",
    [
      ["Dış duvar", "Bütün katlar", 3, 120, null, 3],
      ["Pencere", "Bütün katlar", 72, 1.8, null, 1.6, true],
      ["Giriş kapısı", "Zemin", 2, 2.4, null, 2.6, true],
    ],
  ],
  [
    WALLS,
    "ÖR.03.001",
    [
      ["Bölme duvar", "Bütün katlar", 3, 186, null, 3],
      ["Kapı", "Bütün katlar", 54, 0.9, null, 2.1, true],
    ],
  ],
  [ROOF, "ÖR.04.001", 798],
  [ROOF, "ÖR.04.002", 798],
  [ROOF, "ÖR.04.003", 836],
  [ROOF, "ÖR.04.004", 862.4],
  [FINISH, "ÖR.05.001", 3_946],
  [FINISH, "ÖR.05.003", 1_980],
  [FINISH, "ÖR.05.004", 640],
  [FINISH, "ÖR.05.005", 412.5],
  [FINISH, "ÖR.05.006", 1_120],
  [FINISH, "YBF-01", 24.5],
  [FINISH, "YBF-02", 186],
  [JOINERY, "ÖR.06.001", [["Pencere", "Bütün katlar", 72, 1.8, null, 1.6]]],
  [JOINERY, "ÖR.06.002", [["Giriş kapısı", "Zemin", 2, 2.4, null, 2.6]]],
  [JOINERY, "ÖR.06.003", 54],
  [JOINERY, "ÖR.06.004", 8],
  [PAINT, "ÖR.07.001", 3_946],
  [PAINT, "ÖR.07.002", 862.4],
  [PLUMBING, "ÖR.08.001", 420],
  [PLUMBING, "ÖR.08.002", 286],
  [PLUMBING, "ÖR.08.003", 42],
  [PLUMBING, "ÖR.08.004", 36],
  [HEATING, "ÖR.09.001", 96],
  [HEATING, "ÖR.09.002", 1_140],
  [ELECTRIC, "ÖR.10.001", 318],
  [ELECTRIC, "ÖR.10.002", 264],
  [ELECTRIC, "ÖR.10.003", 318],
  [OUTSIDE, "ÖR.11.001", 340],
  [OUTSIDE, "ÖR.11.002", 1_260],
];

export type { SampleLine, SampleMeasure };
export { SAMPLE_ESTIMATE };
