// The design standard's acceptance gates (TASARIM section 12) on the built host, with
// @handijitcom/qa: every screen, tab and dialog in both themes and the size set. The report goes
// to host/qa-report. The engine adds its screens, dialogs and tasks (program-docs ux/) here.
import { join } from "node:path";

import {
  assertQaPassed,
  defineQa,
  electronHooks,
  runQa,
} from "@handijitcom/qa";
import type { QaPage } from "@handijitcom/qa";
import { test } from "@playwright/test";
import type { Page } from "@playwright/test";

import { PROGRAM } from "../program";
import {
  menu,
  openContract,
  openEstimate,
  openMeasurement,
  openPayment,
  openUnpaid,
  settings,
} from "./drive";
import { launchHost, launchReadOnlyHost, passFirstStart } from "./launch";

/** qa hands its structural page; the program's page is Playwright's. */
const asPage = (page: QaPage): Page => page as unknown as Page;

const section = (name: string) => ({
  name: `Ayarlar: ${name}`,
  open: (page: QaPage) => settings(asPage(page), name),
});

/** Every screen of the engine, with its tabs and dialogs. */
const ROUTES = [
  { name: "Bugün", open: { menu: "Bugün" } },
  { name: "Sözleşmeler", open: { menu: "Sözleşmeler" } },
  ...["Geçici kabul", "Firmalar", "Kesinti şablonları"].map((name) => ({
    name: `Sözleşmeler: ${name}`,
    open: async (page: QaPage) => {
      await menu(asPage(page), "Sözleşmeler");
      await asPage(page).getByRole("tab", { name }).click();
    },
  })),
  {
    name: "Yeni sözleşme",
    open: async (page: QaPage) => {
      await menu(asPage(page), "Sözleşmeler");
      await asPage(page).getByRole("button", { name: "Yeni sözleşme" }).click();
    },
  },
  ...[
    "Özet",
    "Kalemler",
    "Ataşmanlar",
    "Yeşil defter",
    "Hakedişler",
    "İş programı",
    "Taşeronlar",
  ].map((name) => ({
    name: `Sözleşme: ${name}`,
    open: async (page: QaPage) => {
      await openContract(asPage(page));
      await asPage(page).getByRole("tab", { name }).click();
    },
  })),
  {
    name: "Önceki hakedişler",
    open: async (page: QaPage) => {
      await openUnpaid(asPage(page));
      await asPage(page)
        .getByRole("button", { name: "Önceki hakedişleri gir" })
        .click();
    },
  },
  { name: "Ataşmanlar", open: { menu: "Ataşmanlar" } },
  {
    name: "Ataşman gir",
    open: async (page: QaPage) => {
      await menu(asPage(page), "Ataşmanlar");
      await asPage(page).getByRole("button", { name: "Ataşman gir" }).click();
    },
  },
  ...["Ölçüler", "Kroki ve fotoğraflar"].map((name) => ({
    name: `Ataşman: ${name}`,
    open: async (page: QaPage) => {
      await openMeasurement(asPage(page));
      await asPage(page).getByRole("tab", { name }).click();
    },
  })),
  { name: "Hakedişler", open: { menu: "Hakedişler" } },
  {
    name: "Hakedişler: Kurallar",
    open: async (page: QaPage) => {
      await menu(asPage(page), "Hakedişler");
      await asPage(page).getByRole("tab", { name: "Kurallar" }).click();
    },
  },
  {
    name: "Yeni hakediş",
    open: async (page: QaPage) => {
      await menu(asPage(page), "Hakedişler");
      await asPage(page)
        .getByRole("button", { name: "Yeni hakediş" })
        .first()
        .click();
    },
  },
  ...[
    "Özet",
    "Yapılan işler",
    "Fiyat farkı",
    "Kesintiler",
    "İtirazlar",
    "Belgeler",
  ].map((name) => ({
    name: `Hakediş: ${name}`,
    open: async (page: QaPage) => {
      await openPayment(asPage(page));
      await asPage(page).getByRole("tab", { name }).click();
    },
  })),
  { name: "Keşifler", open: { menu: "Keşifler" } },
  {
    name: "Keşif",
    open: (page: QaPage) => openEstimate(asPage(page)),
  },
  ...["Malzeme ihtiyacı", "Revizyonlar", "Belgeler"].map((name) => ({
    name: `Keşif: ${name}`,
    open: async (page: QaPage) => {
      await openEstimate(asPage(page));
      await asPage(page).getByRole("tab", { name }).click();
    },
  })),
  {
    name: "Metraj",
    open: async (page: QaPage) => {
      await openEstimate(asPage(page));
      await asPage(page)
        .getByRole("button", { name: /^Metraj \(/ })
        .first()
        .click();
    },
  },
  { name: "Poz ve fiyatlar", open: { menu: "Poz ve fiyatlar" } },
  ...[
    "Fiyat listeleri",
    "Yeni birim fiyatlar",
    "Endeksler",
    "İş grupları",
    "Birimler",
    "Kurumlar",
  ].map((name) => ({
    name: `Poz ve fiyatlar: ${name}`,
    open: async (page: QaPage) => {
      await menu(asPage(page), "Poz ve fiyatlar");
      await asPage(page).getByRole("tab", { name }).click();
    },
  })),
  { name: "Raporlar", open: { menu: "Raporlar" } },
  ...["Firma", "Örnek veri", "Yedekleme", "Lisans"].map(section),
];

test("QA gates", async () => {
  test.setTimeout(30 * 60_000);
  const { app, page } = await launchHost();
  await passFirstStart(page, { company: "Demir Ticaret", isSample: true });
  const qa = defineQa({
    app: { name: PROGRAM.name, surface: "desktop", ...electronHooks(app) },
    routes: ROUTES,
  });
  const report = await runQa(page, qa, {
    out: join(import.meta.dirname, "../qa-report"),
    checks: ["tour"],
  });
  await app.close();
  assertQaPassed(report);
});

// Every button of every screen, a few screens at a time: pressing them changes the data, so each
// group starts on a sample of its own. What a button does depends on neither theme nor size.
const GROUP = 5;
for (let from = 0; from < ROUTES.length; from += GROUP) {
  const group = ROUTES.slice(from, from + GROUP);
  test(`QA buttons: ${group.map(({ name }) => name).join(", ")}`, async () => {
    test.setTimeout(30 * 60_000);
    const { app, page } = await launchHost();
    await passFirstStart(page, { company: "Demir Ticaret", isSample: true });
    const qa = defineQa({
      app: { name: PROGRAM.name, surface: "desktop", ...electronHooks(app) },
      routes: group,
      viewports: [{ width: 1280, height: 800 }],
      themes: ["light"],
    });
    const report = await runQa(page, qa, {
      out: join(import.meta.dirname, `../qa-report/buttons-${from / GROUP}`),
      checks: ["buttons"],
    });
    await app.close();
    assertQaPassed(report);
  });
}

test("QA guided tours", async () => {
  test.setTimeout(10 * 60_000);
  const { app, page } = await launchHost();
  await passFirstStart(page, { company: "Demir Ticaret", isSample: true });
  const qa = defineQa({
    app: { name: PROGRAM.name, surface: "desktop", ...electronHooks(app) },
    routes: [{ name: "Bugün", open: { menu: "Bugün" } }],
    viewports: [{ width: 1280, height: 800 }],
    themes: ["light"],
    // Every tour Yardım lists, run to its end: a step whose target is not found is a finding.
    tours: {
      open: (each) =>
        asPage(each).getByText("Yardım", { exact: true }).first().click(),
    },
  });
  const report = await runQa(page, qa, {
    out: join(import.meta.dirname, "../qa-report/tours"),
    checks: ["tours"],
  });
  await app.close();
  assertQaPassed(report);
});

test("QA gates of the read-only program", async () => {
  test.setTimeout(30 * 60_000);
  const { app, page } = await launchReadOnlyHost("Demir Ticaret");
  const qa = defineQa({
    app: { name: PROGRAM.name, surface: "desktop", ...electronHooks(app) },
    routes: [
      { name: "Bugün", open: { menu: "Bugün" } },
      ...["Firma", "Yedekleme", "Lisans"].map(section),
    ],
  });
  const report = await runQa(page, qa, {
    out: join(import.meta.dirname, "../qa-report/read-only"),
    // Its buttons are the shell test's: which are greyed, which stay open.
    checks: ["tour"],
  });
  await app.close();
  assertQaPassed(report);
});
