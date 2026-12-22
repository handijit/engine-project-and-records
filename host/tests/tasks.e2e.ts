// The main tasks of a contractor's office on the sample, each inside its budget of clicks
// (program-docs ux/project-and-records.md section 3), on a computer without internet (S12). Keys
// are free: what counts is reaching for the mouse.
import { writeFileSync } from "node:fs";
import { join } from "node:path";

import { writeXlsx } from "@handijitcom/data/sheet";
import { qaFolder } from "@handijitcom/qa";
import { expect, test } from "@playwright/test";
import type { ElectronApplication, Page } from "@playwright/test";

import {
  answerDialogs,
  ask,
  button,
  choose,
  closed,
  dialog,
  field,
  listed,
  menu,
  more,
  openEstimate,
  openRow,
  openUnpaid,
  said,
  tab,
} from "./drive";
import type { Kept } from "./drive";
import { launchHost, passFirstStart } from "./launch";

const SCHOOL = "24 derslikli okul binası";
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64"
);

/** The presses of the mouse a task takes. */
const within = async (
  page: Page,
  budget: number,
  run: () => Promise<void>
): Promise<void> => {
  const count = () =>
    page.evaluate(() => {
      const at = window as unknown as { presses?: number };
      if (at.presses === undefined) {
        at.presses = 0;
        window.addEventListener(
          "pointerdown",
          () => (at.presses = (at.presses ?? 0) + 1),
          true
        );
      }
      return at.presses;
    });
  const before = await count();
  await run();
  const presses = (await count()) - before;
  console.log(`${test.info().title}: ${String(presses)} presses`);
  expect(presses, `${String(presses)} presses`).toBeLessThanOrEqual(budget);
};
/** One task on a sample of its own; `ready` is where its user already stands. */
const task = (
  name: string,
  budget: number,
  ready: (page: Page, app: ElectronApplication) => Promise<void>,
  run: (page: Page) => Promise<void>
): void => {
  test(name, async () => {
    test.setTimeout(90_000);
    const { app, page } = await launchHost({ isOffline: true });
    page.setDefaultTimeout(8_000);
    await passFirstStart(page, { company: "Demir Yapı", isSample: true });
    await ready(page, app);
    await within(page, budget, () => run(page)).catch(
      async (cause: unknown) => {
        await page.screenshot({ path: test.info().outputPath("screen.png") });
        throw cause;
      }
    );
    await app.close();
  });
};
const school = async (page: Page): Promise<Kept> =>
  (await listed(page, "contract.contract")).find(
    ({ role }) => role === "main"
  ) as Kept;

task(
  "G1: a contract out of its bid schedule, its deductions confirmed",
  10,
  async (page, app) => {
    const path = join(qaFolder("qa-files-"), "teklif.xlsx");
    writeFileSync(
      path,
      writeXlsx([
        {
          name: "Teklif",
          columns: [
            "İş Grubu",
            "Sıra No",
            "Yapılacak İşin Adı",
            "Ölçü Birimi",
            "Miktarı",
            "Teklif Birim Fiyatı",
          ].map((header) => ({ header })),
          rows: [
            ["Kaba işler", "K.1", "Beton dökülmesi", "m³", 1_200, 4_250.5],
            ["Kaba işler", "K.2", "Demir işçiliği", "ton", 96.4, 31_400],
            ["İnce işler", "I.1", "Seramik kaplama", "m²", 2_350, 890.75],
          ],
        },
      ])
    );
    await answerDialogs(app, { open: path, save: path });
    await menu(page, "Sözleşmeler");
  },
  async (page) => {
    await button(page, "Yeni sözleşme").click();
    await field(page, "İşin adı").fill("Sağlık ocağı onarımı");
    await choose(page, page, "İdare / işveren", "Örnek İl");
    await field(page, "İşin adı").press("Enter");
    await page.getByRole("switch", { name: /Kamu ihalesi/ }).press("Space");
    await field(page, "İlan tarihi").fill("2026-02-10");
    await field(page, "İlan tarihi").press("Enter");
    const amount = field(page, "Sözleşme bedeli (KDV hariç)");
    await amount.fill("10220462,50");
    await amount.press("Enter");
    await page.getByRole("combobox", { name: /Kalemler nereden/ }).click();
    await page.getByRole("option", { name: /Excel/ }).click();
    await button(page, "İleri").click();
    await said(page, /Kesintileri şablondan al/);
    await page.keyboard.press("ControlOrMeta+Enter");
    await button(page, "Sözleşmeyi aç").click();
    await button(page, "Dosya seç").click();
    await said(page, /· 3 satır/);
    await button(page, "İleri").click();
    await said(page, "K.1");
    await page.keyboard.press("ControlOrMeta+Enter");
    await button(page, "İçe aktar").click();
    await said(page, "Beton dökülmesi");
    await tab(page, "Özet");
    await button(page, "Oranları onayla").click();
    await said(page, "Kesinti oranları onaylandı.");
  }
);

task(
  "G2: a measurement of five lines, one a deduction, with its sketch",
  7,
  async (page, app) => {
    const path = join(qaFolder("qa-files-"), "kroki.png");
    writeFileSync(path, PNG);
    await answerDialogs(app, { open: path, save: path });
    await menu(page, "Ataşmanlar");
  },
  async (page) => {
    await button(page, "Ataşman gir").click();
    await choose(page, dialog(page), "Kalem", "ÖR.05.003");
    await button(dialog(page), "Devam et").click();
    await closed(page);
    const grid = page.getByRole("grid", { name: "Metraj" });
    for (const [at, [what, length]] of [
      ["Koridor", "42"],
      ["Derslik 1", "28,4"],
      ["Derslik 2", "28,4"],
      ["Merdiven", "18"],
      ["Pencere boşlukları", "24"],
    ].entries()) {
      if (at === 0)
        await grid
          .getByRole("row")
          .nth(1)
          .getByRole("gridcell")
          .first()
          .click();
      else await page.keyboard.press("Home");
      // Its place is left out: count, length, height.
      for (const text of [what, "", "", "", "1", length, "", "3"]) {
        if (text !== "") await page.keyboard.type(text ?? "");
        if (text !== "3") await page.keyboard.press("Tab");
      }
      await page.keyboard.press("Enter");
    }
    await grid.getByRole("checkbox").nth(4).click();
    // (42 + 28,4 + 28,4 + 18 − 24) × 3
    await said(page, "Toplam 278,4 m²");
    await tab(page, "Kroki ve fotoğraflar");
    await button(page, "Dosya ekle").click();
    await said(page, "kroki");
    await button(page, "Kontrole gönder").click();
    await said(page, "Ataşman kontrole gönderildi.");
  }
);

task(
  "G3: a waiting measurement is approved",
  3,
  (page) => menu(page, "Ataşmanlar"),
  async (page) => {
    await tab(page, /Kontrolde/);
    await openRow(page, /ÖR\.03\.002/);
    await button(page, "Onayla").click();
    await said(page, "Ataşman onaylandı; yeşil deftere girdi.");
  }
);

task(
  "G3: a waiting measurement goes back with its reason",
  3,
  (page) => menu(page, "Bugün"),
  async (page) => {
    await button(page, /ÖR\.03\.002/).click();
    await button(page, "İade et").click();
    await dialog(page).getByRole("textbox").fill("Pencere sayısı eksik.");
    await button(dialog(page), "İade et").click();
    await said(page, "Pencere sayısı eksik.");
  }
);

task(
  "G4: the month's payment, its indices, its approval and its report",
  9,
  async (page) => {
    // The month before is closed, and this month's work is approved.
    const [open] = await listed(page, "payment.payment", {
      filters: { status: ["calculated"] },
    });
    await ask(page, "payment.approve", { id: open?.id });
    const waiting = await listed(page, "measurement.measurement", {
      filters: { status: ["in_review"] },
    });
    await ask(page, "measurement.review", {
      isApproved: true,
      ids: waiting.map(({ id }) => id),
    });
    await menu(page, "Hakedişler");
  },
  async (page) => {
    await button(page, "Yeni hakediş").click();
    await choose(page, dialog(page), "Sözleşme", SCHOOL);
    await button(dialog(page), "Devam et").click();
    await button(page, "Endeksleri yaz").click();
    for (const index of await dialog(page).getByRole("textbox").all())
      await index.fill("4900,25");
    await button(dialog(page), "Kaydet").click();
    await closed(page);
    await button(page, "Hesapla").click();
    await button(page, "Onayla").click();
    await button(dialog(page), "Onayla").click();
    await button(page, "Raporu yazdır").click();
    await expect(dialog(page)).toBeVisible();
  }
);

task(
  "G5: an item's green ledger",
  3,
  (page) => menu(page, "Sözleşmeler"),
  async (page) => {
    await openRow(page, new RegExp(SCHOOL));
    await tab(page, "Yeşil defter");
    await openRow(page, /ÖR\.01\.002/);
    await expect(
      page.getByRole("table", { name: "Kalemin ataşmanları" })
    ).toContainText("ATŞ-");
  }
);

task(
  "G6: a subcontract's payment, beside the main contract",
  6,
  async (page) => {
    const main = await school(page);
    const waiting = await listed(page, "measurement.measurement", {
      filters: { status: ["in_review"] },
    });
    await ask(page, "measurement.review", {
      isApproved: true,
      ids: waiting.map(({ id }) => id),
    });
    const open = (
      await listed(page, "payment.payment", {
        filters: { status: ["calculated", "draft"] },
      })
    ).filter(({ contract }) => contract !== main.id);
    for (const { id } of open) await ask(page, "payment.approve", { id });
    await menu(page, "Hakedişler");
  },
  async (page) => {
    await button(page, "Yeni hakediş").click();
    await choose(page, dialog(page), "Sözleşme", "uvar");
    await button(dialog(page), "Devam et").click();
    await button(page, "Hesapla").click();
    await said(page, "Hakediş hesaplandı.");
    await menu(page, "Sözleşmeler");
    await openRow(page, new RegExp(SCHOOL));
    await tab(page, "Taşeronlar");
    await expect(
      page.getByRole("table", { name: "Poz karşılaştırması" })
    ).toContainText("ÖR.03.002");
  }
);

task(
  "G7: an estimate at a new list's prices, and the difference",
  5,
  async (page) => {
    const list = await ask<Kept>(page, "pricebook.price-list:save", {
      source: "Örnek Kurum",
      year: 2027,
      kind: "private",
    });
    for (const [code, unit_price] of [
      ["ÖR.02.002", 45_000_000],
      ["ÖR.03.002", 9_900_000],
    ] as const)
      await ask(page, "pricebook.item:save", {
        price_list: list.id,
        code,
        description: "Yeni fiyatlı iş",
        unit: "m²",
        unit_price,
      });
    await openEstimate(page);
  },
  async (page) => {
    await more(page, "Yeniden fiyatla");
    await dialog(page).getByRole("combobox").click();
    await page.getByRole("option", { name: /2027/ }).click();
    await button(dialog(page), "Yeniden fiyatla").click();
    await said(page, "Keşif yeniden fiyatlandı.");
    await said(page, /poz yeni listede yok/);
  }
);

task(
  "G8: what was paid before the program, out of Excel",
  5,
  async (page, app) => {
    const path = join(qaFolder("qa-files-"), "onceki.xlsx");
    writeFileSync(
      path,
      writeXlsx([
        {
          name: "İcmal",
          columns: [{ header: "Poz no" }, { header: "Gerçekleşme" }],
          rows: [
            ["1", 60],
            ["2", 15],
          ],
        },
      ])
    );
    await answerDialogs(app, { open: path, save: path });
    await openUnpaid(page);
  },
  async (page) => {
    await button(page, "Önceki hakedişleri gir").click();
    await field(page, "Son hakedişin numarası").fill("4");
    await field(page, "Dönem sonu").fill("2026-10-31");
    await field(page, "Yapılan işin toplamı (A)").fill("444000");
    await button(page, "Dosyadan al").click();
    await said(page, "2 kalemin kümülatifi alındı.");
    await button(page, "Kaydet").click();
    await said(page, "Önceki hakedişler kaydedildi.");
  }
);
