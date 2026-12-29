// The screens of the engine opened once over the sample in the built host: each draws, none says
// an error. Their pictures go to host/qa-report/screens; the gates themselves are qa.e2e.ts.
import { join } from "node:path";

import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

import {
  answerDialogs,
  ask,
  listed,
  menu,
  openContract,
  openEstimate,
  openMeasurement,
  openPayment,
  openUnpaid,
  openRow,
} from "./drive";
import type { Kept } from "./drive";
import { launchHost, passFirstStart } from "./launch";

const todayIso = (): string => new Date().toLocaleDateString("sv-SE");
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
    await expect(target.filter({ visible: true }).first()).toBeVisible();
    // What it is still fading or reading is over before the picture.
    await page.waitForTimeout(400);
    await page.screenshot({ path: join(OUT, `${name}.png`) });
  };
  await menu(page, "Bugün");
  await seen("today", page.getByText("4. hakediş onay bekliyor"));
  await menu(page, "Raporlar");
  await seen("reports", page.getByText("Hakediş özeti"));
  for (const [file, name] of [
    ["report-payments", "Hakediş özeti"],
    ["report-lines", "Poz bazında gerçekleşme"],
    ["report-deductions", "Kesinti dökümü"],
    ["report-contracts", "Sözleşmelerin genel özeti"],
    ["report-subs", "Ana sözleşme ve taşeron karşılaştırması"],
    ["report-schedule", "İş programı sapması"],
    ["report-measurements", "Onaylanmamış ataşmanlar"],
    ["report-revision", "Keşif revizyon farkı"],
    ["report-materials", "Malzeme ihtiyacı"],
  ] as const) {
    await menu(page, "Raporlar");
    await page
      .getByText(name, { exact: true })
      .filter({ visible: true })
      .first()
      .click();
    await seen(file, page.getByRole("grid").getByRole("gridcell"));
  }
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
  await page
    .getByText("Makine ile sert toprak kazılması")
    .filter({ visible: true })
    .first()
    .click();
  await seen(
    "ledger-entries",
    page.getByRole("table", { name: "Kalemin ataşmanları" })
  );
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Yazdır" }).click();
  await page.waitForTimeout(1_500);
  await seen("green-book", page.getByRole("dialog"));
  await page.keyboard.press("Escape");
  await openContract(page);
  for (const [file, tab, table] of [
    ["contract-variance", "İş programı", "Programa göre durum"],
    ["contract-compare", "Taşeronlar", "Poz karşılaştırması"],
  ] as const) {
    await page.getByRole("tab", { name: tab }).click();
    const target = page.getByRole("table", { name: table });
    await target.scrollIntoViewIfNeeded();
    await seen(file, target);
  }
  await openUnpaid(page);
  await seen("contract-unpaid", page.getByRole("tabpanel"));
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
  await seen(
    "measurement-files",
    page.getByText("contract").filter({ visible: true }).first()
  );
  await page.getByRole("button", { name: "Föyü yazdır" }).click();
  await page.waitForTimeout(1_500);
  await seen("measurement-sheet", page.getByRole("dialog"));
  await page.keyboard.press("Escape");
  await menu(page, "Hakedişler");
  await page.getByRole("tab", { name: /Tümü/ }).click();
  await seen("payments", page.getByRole("table", { name: "Hakedişler" }));
  await page.getByRole("tab", { name: "Kurallar" }).click();
  await seen("payment-rules", page.getByText("Taşeronun hakediş raporu"));
  await page.getByRole("tab", { name: /Onay bekleyen/ }).click();
  await page.getByRole("button", { name: "Yeni hakediş" }).first().click();
  await seen("payment-new", page.getByRole("dialog"));
  await page.keyboard.press("Escape");
  await openPayment(page);
  await seen("payment", page.getByText("Kontrol listesi"));
  for (const [file, tab] of [
    ["payment-lines", "Yapılan işler"],
    ["payment-escalation", "Fiyat farkı"],
    ["payment-deductions", "Kesintiler"],
    ["payment-objections", "İtirazlar"],
    ["payment-papers", "Belgeler"],
  ] as const) {
    await page.getByRole("tab", { name: tab }).click();
    await seen(file, page.getByRole("tabpanel"));
  }
  await openPayment(page);
  await page.getByRole("tab", { name: "Kesintiler" }).click();
  await page.getByRole("button", { name: "Kesileni iade et" }).click();
  await seen("payment-refund", page.getByRole("dialog"));
  await page.keyboard.press("Escape");
  await page
    .getByRole("button", { name: "Onayla ve yazdır", exact: true })
    .click();
  await seen("payment-approve", page.getByText(/Onaylanan hakediş değişmez/));
  await page
    .getByRole("button", { name: "Onayla ve yazdır", exact: true })
    .last()
    .click();
  await page.waitForTimeout(1_500);
  await seen("payment-report", page.getByRole("dialog"));
  await page.keyboard.press("Escape");
  for (const [file, name] of [
    ["paper-work-done", "Yapılan işler listesi"],
    ["paper-summary", "Hakediş icmali"],
    ["paper-escalation", "Fiyat farkı hesap cetveli"],
  ] as const) {
    await page.getByRole("tab", { name: "Belgeler" }).click();
    await page.getByRole("button", { name: `${name}: yazdır` }).click();
    await page.waitForTimeout(1_500);
    await seen(file, page.getByRole("dialog"));
    await page.keyboard.press("Escape");
  }
  // The petition of an objection, and the final payment's own paper.
  const last = (
    await listed(page, "payment.payment", {
      filters: { status: ["approved"] },
      sort: { field: "period_end", direction: "desc" },
    })
  ).find(({ contract_name }) => String(contract_name).startsWith("24 ders"));
  await ask(page, "payment.objection:save", {
    payment: last?.id,
    petition_on: "2026-12-20",
    subject: "2. kat duvar metrajı",
    claimed_amount: 4_500_000,
    reason: "Merdiven duvarı metraja alınmamış.",
  });
  const final = await ask<Kept>(page, "payment.payment:save", {
    contract: last?.["contract"],
    kind: "final",
    period_end: todayIso(),
  });
  await ask(page, "payment.calculate", {
    id: final.id,
    months: [
      {
        month: todayIso().slice(0, 7),
        index_month: todayIso().slice(0, 7),
        work: null,
        is_deferred: true,
      },
    ],
    entered: [],
    extras: [],
  });
  await menu(page, "Hakedişler");
  await page.getByRole("tab", { name: /Onay bekleyen/ }).click();
  await openRow(page, "24 derslikli okul binası");
  await page.getByRole("tab", { name: "Belgeler" }).click();
  await page
    .getByRole("button", { name: "Kesin hesap cetveli: yazdır" })
    .click();
  await page.waitForTimeout(1_500);
  await seen("paper-final-account", page.getByRole("dialog"));
  await page.keyboard.press("Escape");
  await menu(page, "Hakedişler");
  await page
    .getByRole("tab", { name: /Onaylı/ })
    .first()
    .click();
  await openRow(page, "24 derslikli okul binası");
  await page.getByRole("tab", { name: "İtirazlar" }).click();
  await page.getByRole("button", { name: "Dilekçeyi yazdır" }).first().click();
  await page.waitForTimeout(1_500);
  await seen("paper-objection", page.getByRole("dialog"));
  await app.close();
  expect(errors).toEqual([]);
});
