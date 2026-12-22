// S11 on the screens: a bid schedule of two thousand lines brought in from Excel, measured, worked
// out and approved, each screen of it drawn in time.
import { writeFileSync } from "node:fs";
import { join } from "node:path";

import { writeXlsx } from "@handijitcom/data/sheet";
import { qaFolder } from "@handijitcom/qa";
import { expect, test } from "@playwright/test";

import {
  answerDialogs,
  ask,
  button,
  dialog,
  listed,
  menu,
  openRow,
  said,
  tab,
} from "./drive";
import type { Kept } from "./drive";
import { launchHost, passFirstStart } from "./launch";

const LINES = 2_000;

test("a payment of two thousand lines", async () => {
  test.setTimeout(600_000);
  const { app, page } = await launchHost();
  await passFirstStart(page, { company: "Demir Yapı", isSample: false });
  const took = async (
    what: string,
    limit: number,
    run: () => Promise<void>
  ) => {
    const from = Date.now();
    await run();
    const spent = Date.now() - from;
    console.log(`${what}: ${String(spent)} ms`);
    expect.soft(spent, what).toBeLessThan(limit);
  };
  const employer = await ask<Kept>(page, "party.account:save", {
    name: "İdare",
    kind: "administration",
  });
  const contract = await ask<Kept>(page, "contract.contract:save", {
    name: "Hastane binası",
    employer: employer.id,
    signed_on: "2026-01-05",
    amount: 100_000_000_000,
  });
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
        rows: Array.from({ length: LINES }, (_, index) => [
          `Grup ${String(1 + (index % 8))}`,
          `P.${String(index + 1)}`,
          `${String(index + 1)} numaralı imalatın yapılması`,
          "m²",
          100 + (index % 700),
          12.5 + index / 4,
        ]),
      },
    ])
  );
  await answerDialogs(app, { open: path, save: path });
  await menu(page, "Sözleşmeler");
  await openRow(page, /Hastane binası/);
  await tab(page, "Kalemler");
  await button(page, "Teklif cetvelini içe al").click();
  await button(page, "Dosya seç").click();
  await said(page, /· 2\.000 satır/);
  await button(page, "İleri").click();
  await took("two thousand lines checked", 10_000, async () => {
    await button(page, "İleri").click();
    await said(page, /2\.000 yeni kayıt eklenecek/);
  });
  await took("written and drawn", 15_000, async () => {
    await button(page, "İçe aktar").click();
    await expect(page.getByText("P.1", { exact: true }).first()).toBeVisible({
      timeout: 60_000,
    });
  });
  await ask(page, "contract.applyDeductionTemplate", {
    contract: contract.id,
    template: "public_2025",
  });
  await ask(page, "contract.confirmDeductions", { contract: contract.id });
  const lines = await ask<readonly Kept[]>(page, "contract.sheet", {
    contract: contract.id,
  });
  expect(lines).toHaveLength(LINES);
  const made: string[] = [];
  for (const [index, { id: line }] of lines.entries())
    made.push(
      (
        await ask<Kept>(page, "measurement.measurement:save", {
          contract: contract.id,
          line,
          measured_on: "2026-11-20",
          qty: 123_400 + index,
        })
      ).id
    );
  await took("two thousand measurements approved", 10_000, async () => {
    // A thousand at once is the most one call takes.
    for (const ids of [made.slice(0, 1_000), made.slice(1_000)])
      await ask(page, "measurement.review", { isApproved: true, ids });
  });
  const payment = await ask<Kept>(page, "payment.payment:save", {
    contract: contract.id,
    period_end: "2026-11-30",
  });
  await menu(page, "Hakedişler");
  await took("the draft's page", 3_000, async () => {
    await openRow(page, /Hastane binası/);
    await button(page, "Hesapla").waitFor();
  });
  await took("worked out", 5_000, async () => {
    await button(page, "Hesapla").click();
    await button(page, "Onayla").waitFor();
  });
  await took("its lines", 3_000, async () => {
    await tab(page, "Yapılan işler");
    await said(page, "P.1");
  });
  await took("its lines left", 1_500, async () => {
    await tab(page, "Özet");
    await said(page, "Hakediş hesabı");
  });
  await took("approved", 10_000, async () => {
    await button(page, "Onayla").click();
    await button(dialog(page), "Onayla").click();
    await button(page, "Raporu yazdır").waitFor();
  });
  await took("the list of its works on paper", 10_000, async () => {
    await tab(page, "Belgeler");
    await button(page, "Yapılan işler listesi: yazdır").click();
    await dialog(page).waitFor();
  });
  await page.keyboard.press("Escape");
  await menu(page, "Sözleşmeler");
  await openRow(page, /Hastane binası/);
  await took("the green ledger", 3_000, async () => {
    await tab(page, "Yeşil defter");
    await said(page, "P.1");
  });
  await took("a row of it", 1_500, async () => {
    await openRow(page, /P\.1 /);
    await page.getByRole("table", { name: "Kalemin ataşmanları" }).waitFor();
  });
  expect((await listed(page, "payment.payment"))[0]).toMatchObject({
    id: payment.id,
    status: "approved",
  });

  await app.close();
});
