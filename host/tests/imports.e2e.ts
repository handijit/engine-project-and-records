// Every kind the import takes, out of a CSV and an Excel file, to its row and back.
import { writeFileSync } from "node:fs";
import { join } from "node:path";

import { writeXlsx } from "@handijitcom/data/sheet";
import { qaFolder } from "@handijitcom/qa";
import { expect, test } from "@playwright/test";

import { IMPORT_FILES } from "../../__tests__/support/imports";
import { answerDialogs, ask, button, listed, settings } from "./drive";
import type { Kept } from "./drive";
import { launchHost, passFirstStart } from "./launch";

test("a file of every kind is brought in and taken back, from CSV and Excel", async () => {
  test.setTimeout(300_000);
  const { app, page } = await launchHost({ isOffline: true });
  page.setDefaultTimeout(10_000);
  await passFirstStart(page, { company: "Demir Yapı", isSample: false });
  // What the files' rows belong to.
  const list = await ask<Kept>(page, "pricebook.price-list:save", {
    source: "Deneme Kurumu",
    year: 2026,
    kind: "official",
  });
  await ask(page, "pricebook.item:save", {
    price_list: list.id,
    code: "D.1",
    description: "Tuğla duvar",
    unit: "m²",
    unit_price: 8_000_000,
  });
  await ask(page, "estimate.estimate:save", {
    name: "Okul",
    price_list: list.id,
  });
  await ask(page, "contract.contract:save", {
    name: "Okul binası",
    employer: (
      await ask<Kept>(page, "party.account:save", {
        name: "İdare",
        kind: "administration",
      })
    ).id,
    signed_on: "2026-03-01",
    amount: 100_000_000,
  });
  const folder = qaFolder("qa-files-");
  for (const file of IMPORT_FILES)
    for (const way of ["csv", "xlsx"] as const)
      await test.step(`${file.label}, ${way}`, async () => {
        const path = join(folder, `aktar-${file.channel}.${way}`);
        writeFileSync(
          path,
          way === "csv"
            ? `\uFEFF${file.headers.join(";")}\r\n${file.row.map(({ text }) => text).join(";")}\r\n`
            : writeXlsx([
                {
                  name: "Liste",
                  columns: file.headers.map((header, index) =>
                    file.row[index]?.value instanceof Date
                      ? { header, kind: "date" as const }
                      : { header }
                  ),
                  rows: [
                    file.row.map(({ value }) =>
                      value instanceof Date
                        ? value.toISOString().slice(0, 10)
                        : value
                    ),
                  ],
                },
              ])
        );
        await answerDialogs(app, { open: path, save: path });
        const before = (await listed(page, file.channel)).length;
        await settings(page, "İçe ve dışa aktarma");
        await button(page, "İçe aktarmayı başlat").click();
        await page
          .getByRole("radio", { name: file.label, exact: true })
          .click();
        await button(page, "Dosya seç").click();
        await expect(page.getByText(/· 1 satır/)).toBeVisible();
        await button(page, "İleri").click();
        await button(page, "İleri").click();
        await expect(page.getByText(/1 yeni kayıt eklenecek/)).toBeVisible();
        await button(page, "İçe aktar").click();
        await button(page, "Geri al").waitFor();
        expect(await listed(page, file.channel)).toContainEqual(
          expect.objectContaining(file.kept)
        );
        await button(page, "Geri al").click();
        await expect
          .poll(async () => (await listed(page, file.channel)).length)
          .toBe(before);
      });
  await app.close();
});
