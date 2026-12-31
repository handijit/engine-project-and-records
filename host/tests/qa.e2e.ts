// The design standard's acceptance gates (TASARIM section 12) on the built host, with
// @handijitcom/qa: every screen, tab and dialog in both themes and the size set. The report goes
// to host/qa-report. The engine adds its screens, dialogs and tasks (program-docs ux/) here.
import { join } from "node:path";

import {
  assertQaPassed,
  DEFAULT_ALLOW,
  defineQa,
  electronHooks,
  engineOf,
  keepScreenList,
  runQa,
} from "@handijitcom/qa";
import type { QaPage, QaReport } from "@handijitcom/qa";
import { test } from "@playwright/test";
import type { Page } from "@playwright/test";

import { PROGRAM } from "../program";
import {
  leaveTo,
  openContract,
  openEstimate,
  openMeasurement,
  openPayment,
  openRow,
  openUnpaid,
  settings,
  tab,
  thisYear,
} from "./drive";
import { launchHost, launchReadOnlyHost, passFirstStart } from "./launch";

/** The engine's own folder, and the folder of the runs' reports. */
const ROOT = join(import.meta.dirname, "../..");
const REPORTS_FOLDER = join(import.meta.dirname, "../qa-report");
const ENGINE = engineOf(ROOT);

/** qa hands its structural page; the program's page is Playwright's. */
const asPage = (page: QaPage): Page => page as unknown as Page;

const section = (name: string) => ({
  name: `Ayarlar: ${name}`,
  open: (page: QaPage) => settings(asPage(page), name),
});

const click = (page: Page, name: string | RegExp) =>
  page
    .getByRole("button", { name, exact: typeof name === "string" })
    .first()
    .click();
const dialog = (name: string, ...steps: readonly string[]) => ({
  name,
  open: async (qaPage: QaPage): Promise<void> => {
    const page = asPage(qaPage);
    const [first = name, item] = steps;
    await click(page, first);
    if (item !== undefined)
      await page.getByRole("menuitem", { name: item, exact: true }).click();
  },
});
/** A dialog under the record's "Diğer işlemler". */
const more = (name: string) => dialog(name, "Diğer işlemler", name);
/** A record's page on one of its tabs. */
const on =
  (open: (page: Page) => Promise<void>, name: string) =>
  async (page: QaPage): Promise<void> => {
    await open(asPage(page));
    await tab(asPage(page), name);
  };
/** A screen a button of a page opens. */
const through =
  (open: (page: Page) => Promise<void>, ...names: readonly string[]) =>
  async (page: QaPage): Promise<void> => {
    await open(asPage(page));
    for (const name of names) await click(asPage(page), name);
  };
const list = (item: string) => (page: Page) => leaveTo(page, item);

const REPORTS = [
  "Hakediş özeti",
  "Poz bazında gerçekleşme",
  "Kesinti dökümü",
  "Sözleşmelerin genel özeti",
  "Ana sözleşme ve taşeron karşılaştırması",
  "İş programı sapması",
  "Onaylanmamış ataşmanlar",
  "Keşif revizyon farkı",
  "Malzeme ihtiyacı",
];

/** The sections of Ayarlar with the ids of their cards: all of them stand on one page. */
const SECTIONS = {
  Firma: "company",
  "Belge seçenekleri": "documents",
  "İçe ve dışa aktarma": "transfer",
  Yedekleme: "backup",
  "Örnek veri": "sample",
  Lisans: "license",
  Görünüm: "display",
} as const;

/**
 * Every screen of the engine, with its tabs and dialogs. A menu item comes back on the tab it was
 * left on: a page with tabs is opened on its first by name.
 */
const ROUTES = [
  { name: "Bugün", open: { menu: "Bugün" }, dialogs: [dialog("Ataşman gir")] },
  {
    name: "Sözleşmeler",
    open: on(list("Sözleşmeler"), "Devam eden"),
    tabs: ["Devam eden", "Geçici kabul", "Kesin kabul", "Tümü"],
  },
  {
    name: "Firmalar",
    open: on(list("Sözleşmeler"), "Firmalar"),
    dialogs: [dialog("Yeni firma")],
  },
  {
    name: "Kesinti şablonları",
    open: on(list("Sözleşmeler"), "Kesinti şablonları"),
  },
  {
    name: "Yeni sözleşme",
    // The button is the contracts' tab's.
    open: async (page: QaPage) => {
      await on(list("Sözleşmeler"), "Devam eden")(page);
      await click(asPage(page), "Yeni sözleşme");
    },
    dialogs: [dialog("Yeni firma")],
  },
  {
    name: "Sözleşme",
    open: (page: QaPage) => openContract(asPage(page)),
    tabs: [
      "Özet",
      "Kalemler",
      "Ataşmanlar",
      "Yeşil defter",
      "Hakedişler",
      "İş programı",
      "Taşeronlar",
    ],
    dialogs: [
      dialog("Şablonu uygula"),
      dialog("Kesinti ekle"),
      more("Durumu değiştir"),
      more("Sil"),
    ],
  },
  {
    name: "Yeni taşeron sözleşmesi",
    open: async (page: QaPage) => {
      await on(openContract, "Taşeronlar")(page);
      await click(asPage(page), "Taşeron sözleşmesi aç");
    },
  },
  {
    name: "Yeşil defterin kalemi",
    open: on(openContract, "Yeşil defter"),
    dialogs: [
      {
        name: "Kalemin ataşmanları",
        open: (page: QaPage) => openRow(asPage(page), /ÖR\.01\.002/),
      },
    ],
  },
  {
    name: "Teklif cetvelini içe al",
    open: async (page: QaPage) => {
      await on(openUnpaid, "Kalemler")(page);
      await click(asPage(page), "Teklif cetvelini içe al");
    },
  },
  {
    name: "Önceki hakedişler",
    open: through(openUnpaid, "Önceki hakedişleri gir"),
  },
  {
    name: "Ataşmanlar",
    open: on(list("Ataşmanlar"), "Onay bekleyen"),
    tabs: ["Onay bekleyen", "İade edildi", "Onaylı", "Tümü"],
    dialogs: [dialog("Ataşman gir")],
  },
  {
    name: "Ataşman",
    open: (page: QaPage) => openMeasurement(asPage(page)),
    tabs: ["Ölçüler", "Kroki ve fotoğraflar"],
    dialogs: [more("İade et"), more("Bilgileri düzenle"), more("Sil")],
  },
  {
    name: "Hakedişler",
    open: on(list("Hakedişler"), "Onay bekleyen"),
    tabs: ["Onay bekleyen", "Onaylı", "Tümü", "Kurallar"],
    dialogs: [dialog("Yeni hakediş")],
  },
  {
    name: "Hakediş",
    open: (page: QaPage) => openPayment(asPage(page)),
    tabs: [
      "Özet",
      "Yapılan işler",
      "Fiyat farkı",
      "Kesintiler",
      "İtirazlar",
      "Belgeler",
    ],
    dialogs: [dialog("Onayla ve yazdır"), more("Dönemi değiştir"), more("Sil")],
  },
  {
    name: "Hakediş: Kesintiler",
    open: on(openPayment, "Kesintiler"),
    dialogs: [dialog("Kesileni iade et")],
  },
  {
    name: "Hakediş: İtirazlar",
    open: on(openPayment, "İtirazlar"),
    dialogs: [dialog("İtirazım var")],
  },
  {
    name: "Keşifler",
    open: on(list("Keşifler"), "Taslak"),
    tabs: ["Taslak", "Sözleşmeye aktarıldı", "Önceki revizyonlar", "Tümü"],
    dialogs: [dialog("Yeni keşif")],
  },
  {
    name: "Keşif",
    open: (page: QaPage) => openEstimate(asPage(page)),
    tabs: ["Pozlar", "Malzeme ihtiyacı", "Revizyonlar", "Belgeler"],
    dialogs: [more("Düzenle"), more("Yeniden fiyatla"), more("Sil")],
  },
  {
    name: "Metraj",
    open: async (page: QaPage) => {
      await openEstimate(asPage(page));
      await click(asPage(page), /^Metraj \(/);
    },
  },
  {
    name: "Pozları dosyadan al",
    open: async (page: QaPage) => {
      await openEstimate(asPage(page));
      await more("Pozları dosyadan al").open(page);
    },
  },
  {
    name: "Poz ve fiyatlar",
    open: on(list("Poz ve fiyatlar"), "Pozlar"),
    tabs: [
      "Pozlar",
      "Fiyat listeleri",
      "Yeni birim fiyatlar",
      "Endeksler",
      "İş grupları",
      "Birimler",
      "Kurumlar",
    ],
  },
  { name: "Raporlar", open: { menu: "Raporlar" } },
  ...REPORTS.map((name) => ({
    name: `Rapor: ${name}`,
    open: async (page: QaPage) => {
      await leaveTo(asPage(page), "Raporlar");
      await click(asPage(page), new RegExp(`^${name}`));
    },
  })),
  ...Object.keys(SECTIONS).map((name) => ({ ...section(name), dialogs: [] })),
];

/** Opened by a button that writes, which the read-only program greys: the shell test's. */
const WRITING = new Set([
  "Yeni sözleşme",
  "Yeni taşeron sözleşmesi",
  "Önceki hakedişler",
  "Pozları dosyadan al",
]);

/** The screens that show the regulation's own terms below; every other is measured without them. */
const TERM_SCREENS = new Set([
  "Kesinti şablonları",
  "Sözleşme",
  "Hakediş",
  "Hakediş: Kesintiler",
  "Rapor: Kesinti dökümü",
]);
/** The regulation's own terms, by their exact phrases: none of them is a customer's account. */
const allow = [
  ...DEFAULT_ALLOW,
  "Kesin hesap kesintisi",
  "Kesin hesabı verilmemiş imalat",
  "Kesin hesap cetveli",
  "kesin hesap cetveli",
  "Fiyat farkı hesap cetveli",
];

/** Where a figure of the bar lands: on its list, whatever it reads that day. */
const FIGURES: readonly (readonly [RegExp, string])[] = [
  [/^Süren iş [\d•−-]/u, "Sözleşmeler"],
  [/^Onay bekleyen [\d•−-]/u, "Hakedişler"],
  [/^Alacak [\d•−-]/u, "Hakedişler"],
  [/^Borç [\d•−-]/u, "Hakedişler"],
];
/** Where a tile of Bugün lands: the list its number counts, whatever the number is that day. */
const NAMED = Object.fromEntries(
  Object.entries({
    "Hakediş dönemi gelen sözleşme": "Sözleşmeler",
    "Onay bekleyen ataşman": "Ataşmanlar",
    "İade edilen ataşman": "Ataşmanlar",
    "Onay bekleyen hakediş": "Hakedişler",
  }).flatMap(([tile, list]) =>
    Array.from({ length: 100 }, (_, count) => [
      `${tile} ${String(count)} Listeyi gör →`,
      list,
    ])
  )
);
const TARGETS = new Proxy<Record<string, string>>(NAMED, {
  get: (named, label) =>
    named[String(label)] ??
    FIGURES.find(([begins]) => begins.test(String(label)))?.[1],
});

/** The gates of these screens: those that show the regulation's terms apart from the others. */
const passGates = async (
  { app, page }: Pick<Awaited<ReturnType<typeof launchHost>>, "app" | "page">,
  routes: typeof ROUTES,
  folder: string,
  /** The run opens every screen with all it has: the programs need not repeat it. */
  isWhole: boolean
): Promise<void> => {
  const reports: QaReport[] = [];
  for (const isTerms of [false, true])
    reports.push(
      await runQa(
        page,
        defineQa({
          app: {
            name: PROGRAM.name,
            surface: "desktop",
            ...electronHooks(app),
          },
          ...(isWhole ? { engine: ENGINE } : {}),
          routes: routes.filter(
            ({ name }) => TERM_SCREENS.has(name) === isTerms
          ),
          ...(isTerms ? { allow } : {}),
        }),
        {
          out: join(
            REPORTS_FOLDER,
            `${folder}-${isTerms ? "terms" : "screens"}`
          ),
          checks: ["tour"],
        }
      )
    );
  await app.close();
  // Both are read before either fails.
  for (const report of reports) assertQaPassed(report);
};

test("QA gates", async () => {
  test.setTimeout(45 * 60_000);
  const host = await launchHost();
  await passFirstStart(host.page, {
    company: "Demir Ticaret",
    isSample: true,
  });
  await passGates(host, ROUTES, "gates", true);
});

/** The run of the buttons on `routes`; what a button does depends on neither theme nor size. */
const pressAll = async (
  { app, page }: Pick<Awaited<ReturnType<typeof launchHost>>, "app" | "page">,
  routes: typeof ROUTES,
  folder: string,
  selector?: string
): Promise<QaReport> => {
  const qa = defineQa({
    app: { name: PROGRAM.name, surface: "desktop", ...electronHooks(app) },
    engine: ENGINE,
    // A press goes from any screen to one with the terms: which has them, the gates above say.
    allow,
    routes,
    targets: TARGETS,
    viewports: [{ width: 1280, height: 800 }],
    themes: ["light"],
    ...(selector === undefined ? {} : { buttons: { selector } }),
  });
  return runQa(page, qa, {
    out: join(REPORTS_FOLDER, folder),
    checks: ["buttons"],
  });
};

// Every button of every screen, a few screens at a time: pressing them changes the data, so each
// group starts on a sample of its own.
const GROUP = 5;
const isSection = ({ name }: { readonly name: string }): boolean =>
  name.startsWith("Ayarlar: ");
const PRESSED = ROUTES.filter((route) => !isSection(route));
/** Their last press deletes the record the screens after them open: those start on a new sample. */
const DELETING = new Set(["Sözleşme", "Hakediş", "Keşif"]);
const GROUPS = PRESSED.reduce<(typeof ROUTES)[]>((groups, route, at) => {
  const before = PRESSED[at - 1];
  if (at % GROUP === 0 || (before !== undefined && DELETING.has(before.name)))
    groups.push([]);
  groups.at(-1)?.push(route);
  return groups;
}, []);
for (const group of GROUPS) {
  test(`QA buttons: ${group.map(({ name }) => name).join(", ")}`, async () => {
    test.setTimeout(60 * 60_000);
    const host = await launchHost();
    await passFirstStart(host.page, {
      company: "Demir Ticaret",
      isSample: true,
    });
    const report = await pressAll(
      host,
      group,
      `buttons-from-${String(PRESSED.indexOf(group[0] as (typeof PRESSED)[number]))}`
    );
    await host.app.close();
    assertQaPassed(report);
  });
}

// The sections of Ayarlar are one page: each is pressed on its own card, once.
test("QA buttons: Ayarlar", async () => {
  test.setTimeout(30 * 60_000);
  const host = await launchHost();
  await passFirstStart(host.page, { company: "Demir Ticaret", isSample: true });
  const controls = [
    "button",
    "a[href]",
    '[role="switch"]',
    '[role="radio"]',
    'input[type="checkbox"]',
    'input[type="radio"]',
    "summary",
  ].join(", ");
  const reports: QaReport[] = [];
  for (const route of ROUTES.filter(isSection)) {
    const name = route.name.replace("Ayarlar: ", "") as keyof typeof SECTIONS;
    const id = SECTIONS[name];
    const card = `#hd-settings-${id} :is(${controls})`;
    // The last press of the section before may have left a window open.
    await host.page.reload();
    await settings(host.page, name);
    await host.page.locator(card).first().waitFor();
    console.log(
      `${route.name}: ${String(await host.page.locator(card).filter({ visible: true }).count())} buttons`
    );
    reports.push(await pressAll(host, [route], `buttons-${id}`, card));
  }
  await host.app.close();
  // All are read before any fails.
  for (const report of reports) assertQaPassed(report);
});

// Every field of every screen typed in, a few screens at a time.
for (let from = 0; from < ROUTES.length; from += GROUP) {
  const group = ROUTES.slice(from, from + GROUP);
  test(`QA typing: ${group.map(({ name }) => name).join(", ")}`, async () => {
    test.setTimeout(30 * 60_000);
    const { app, page } = await launchHost();
    await passFirstStart(page, { company: "Demir Ticaret", isSample: true });
    const qa = defineQa({
      app: { name: PROGRAM.name, surface: "desktop", ...electronHooks(app) },
      engine: ENGINE,
      allow,
      routes: group,
      viewports: [{ width: 1280, height: 800 }],
      themes: ["light"],
    });
    const report = await runQa(page, qa, {
      out: join(REPORTS_FOLDER, `typing-${from / GROUP}`),
      checks: ["typing"],
    });
    await app.close();
    assertQaPassed(report);
  });
}

test("QA imports", async () => {
  test.setTimeout(20 * 60_000);
  const { app, page } = await launchHost();
  await passFirstStart(page, { company: "Demir Ticaret", isSample: true });
  const seen = (item: string, name: string) => (each: QaPage) =>
    on(list(item), name)(each);
  const qa = defineQa({
    app: { name: PROGRAM.name, surface: "desktop", ...electronHooks(app) },
    engine: ENGINE,
    routes: [{ name: "Bugün", open: { menu: "Bugün" } }],
    viewports: [{ width: 1280, height: 800 }],
    themes: ["light"],
    imports: {
      open: async (each) => {
        await settings(asPage(each), "İçe ve dışa aktarma");
        await click(asPage(each), "İçe aktarmayı başlat");
      },
      values: {
        "pricebook.item": { price_list: `Örnek Kurum ${String(thisYear())}` },
        // A month the sample's indices do not reach, whatever the day.
        "pricebook.index-value": { month: `03.${String(thisYear() + 1)}` },
        "estimate.line": { estimate: "KŞF-000001", code: "ÖR.02.005" },
        // A work of the price list: its words come from there.
        "contract.line": { contract: "SZL-000001", code: "ÖR.02.005" },
      },
      lists: {
        "pricebook.item": seen("Poz ve fiyatlar", "Pozlar"),
        "pricebook.index-value": seen("Poz ve fiyatlar", "Endeksler"),
        "estimate.line": (each) => openEstimate(asPage(each)),
        "contract.line": on(openContract, "Kalemler"),
        "party.account": seen("Sözleşmeler", "Firmalar"),
      },
    },
  });
  const report = await runQa(page, qa, {
    out: join(REPORTS_FOLDER, "imports"),
    checks: ["imports"],
  });
  await app.close();
  assertQaPassed(report);
});

test("QA guided tours", async () => {
  test.setTimeout(10 * 60_000);
  const { app, page } = await launchHost();
  await passFirstStart(page, { company: "Demir Ticaret", isSample: true });
  const qa = defineQa({
    app: { name: PROGRAM.name, surface: "desktop", ...electronHooks(app) },
    engine: ENGINE,
    routes: [{ name: "Bugün", open: { menu: "Bugün" } }],
    viewports: [{ width: 1280, height: 800 }],
    themes: ["light"],
    // Every tour Yardım lists, run to its end: a step whose target is not found is a finding.
    tours: {
      open: (each) =>
        asPage(each)
          .getByText("Yardım", { exact: true })
          .filter({ visible: true })
          .first()
          .click(),
    },
  });
  const report = await runQa(page, qa, {
    out: join(REPORTS_FOLDER, "tours"),
    checks: ["tours"],
  });
  await app.close();
  assertQaPassed(report);
});

// Its buttons are the shell test's: which are greyed, which stay open.
test("QA gates of the read-only program", async () => {
  test.setTimeout(45 * 60_000);
  await passGates(
    await launchReadOnlyHost("Demir Ticaret"),
    ROUTES.filter(({ name }) => !WRITING.has(name)).map((route) => ({
      ...route,
      dialogs: [],
    })),
    "read-only",
    false
  );
});

// Last: what passed above, for the programs of this engine to leave out of their own runs.
test("QA screen list", () => {
  keepScreenList({
    reports: REPORTS_FOLDER,
    engine: ENGINE,
    program: PROGRAM,
    file: join(ROOT, "qa-screens.json"),
  });
});
