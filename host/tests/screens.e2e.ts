// The screens of the engine opened once over the sample in the built host: each draws, none says
// an error. Their pictures go to host/qa-report/screens; the gates themselves are qa.e2e.ts.
import { join } from "node:path";

import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

import {
  answerDialogs,
  menu,
  openContract,
  openEstimate,
  openMeasurement,
} from "./drive";
import { launchHost, passFirstStart } from "./launch";

const OUT = join(import.meta.dirname, "../qa-report/screens");

test("the screens open over the sample", async () => {
  const { app, page } = await launchHost();
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  await passFirstStart(page, { company: "Demir Yapı", isSample: true });
  const seen = async (name: string, target: ReturnType<Page["locator"]>) => {
    await expect(target.first()).toBeVisible();
    // What it is still fading or reading is over before the picture.
    await page.waitForTimeout(400);
    await page.screenshot({ path: join(OUT, `${name}.png`) });
  };
  await menu(page, "Keşifler");
  await seen("estimates", page.getByText("KŞF-000001"));
  await openEstimate(page);
  await seen("estimate", page.getByRole("grid", { name: "Keşif pozları" }));
  for (const [file, tab] of [
    ["estimate-materials", "Malzeme ihtiyacı"],
    ["estimate-revisions", "Revizyonlar"],
    ["estimate-documents", "Belgeler"],
  ] as const) {
    await page.getByRole("tab", { name: tab }).click();
    await seen(file, page.getByRole("tabpanel"));
  }
  await openEstimate(page);
  await page
    .getByRole("button", { name: /^Metraj \(/ })
    .first()
    .click();
  await seen("take-off", page.getByRole("grid", { name: "Metraj" }));
  await menu(page, "Sözleşmeler");
  await seen("contracts", page.getByText("SZL-000001"));
  for (const [file, tab] of [
    ["firms", "Firmalar"],
    ["deduction-templates", "Kesinti şablonları"],
  ] as const) {
    await page.getByRole("tab", { name: tab }).click();
    await seen(file, page.getByRole("table", { name: tab }));
  }
  await openContract(page);
  await seen("contract", page.getByRole("table", { name: "Kesintiler" }));
  await page
    .getByRole("grid", { name: "Fiyat farkı katsayıları" })
    .scrollIntoViewIfNeeded();
  await seen(
    "contract-escalation",
    page.getByRole("grid", { name: "Fiyat farkı katsayıları" })
  );
  for (const [file, tab] of [
    ["contract-lines", "Kalemler"],
    ["contract-payments", "Hakedişler"],
    ["contract-schedule", "İş programı"],
    ["contract-subs", "Taşeronlar"],
  ] as const) {
    await page.getByRole("tab", { name: tab }).click();
    await seen(file, page.getByRole("tabpanel"));
  }
  for (const [file, tab] of [
    ["contract-measurements", "Ataşmanlar"],
    ["contract-ledger", "Yeşil defter"],
  ] as const) {
    await page.getByRole("tab", { name: tab }).click();
    await seen(
      file,
      page.getByRole("table", { name: tab }).getByRole("row").nth(1)
    );
  }
  await page.getByText("Makine ile sert toprak kazılması").first().click();
  await seen(
    "ledger-entries",
    page.getByRole("table", { name: "Kalemin ataşmanları" })
  );
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Yazdır" }).click();
  await page.waitForTimeout(1_500);
  await seen("green-book", page.getByRole("dialog"));
  await page.keyboard.press("Escape");
  await page.getByRole("tab", { name: "Hakedişler" }).click();
  await page.getByRole("button", { name: "Önceki hakedişleri gir" }).click();
  await seen(
    "contract-opening",
    page.getByRole("grid", { name: "Kalemlerin kümülatifi" })
  );
  await menu(page, "Sözleşmeler");
  await page.getByRole("button", { name: "Yeni sözleşme" }).click();
  await seen("contract-new", page.getByRole("button", { name: "Yeni firma" }));
  await menu(page, "Ataşmanlar");
  await seen("measurements", page.getByRole("table", { name: "Ataşmanlar" }));
  await page.getByRole("button", { name: "Ataşman gir" }).first().click();
  await seen("measurement-new", page.getByRole("dialog"));
  await page.keyboard.press("Escape");
  await openMeasurement(page);
  await seen("measurement", page.getByRole("grid", { name: "Metraj" }));
  await page.getByRole("tab", { name: "Kroki ve fotoğraflar" }).click();
  await answerDialogs(app, {
    open: join(OUT, "contract.png"),
    save: join(OUT, "yok.pdf"),
  });
  await page.getByRole("button", { name: "Dosya ekle" }).first().click();
  await seen("measurement-files", page.getByText("contract").first());
  await page.getByRole("button", { name: "Föyü yazdır" }).click();
  await page.waitForTimeout(1_500);
  await seen("measurement-sheet", page.getByRole("dialog"));
  await app.close();
  expect(errors).toEqual([]);
});
