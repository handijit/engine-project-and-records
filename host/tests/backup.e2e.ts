// A measurement's sketches and the backup, in the built host: closing the program takes a backup,
// and that backup brings everything back in a program of its own (S12).
import { existsSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { qaFolder } from "@handijitcom/qa";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

import {
  answerDialogs,
  button,
  dialog,
  field,
  listed,
  menu,
  openMeasurement,
  openPayment,
  said,
  settings,
  tab,
} from "./drive";
import { launchHost, passFirstStart } from "./launch";

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64"
);

/** Every backup below a data folder. */
const backupsIn = (folder: string): string[] =>
  existsSync(folder)
    ? readdirSync(folder, { recursive: true, encoding: "utf8" })
        .filter((name) => name.endsWith("_otomatik.zip"))
        .map((name) => join(folder, name))
    : [];

const files = async (page: Page): Promise<void> => {
  await openMeasurement(page);
  await tab(page, "Kroki ve fotoğraflar");
};
/** What the payment waiting for its approval comes to. */
const payable = async (page: Page): Promise<string> => {
  await openPayment(page);
  return page
    .getByText(/ödenecek [\d.]+,\d\d TL/)
    .first()
    .innerText();
};

test("closing takes a backup, and it brings the files back", async () => {
  test.setTimeout(180_000);
  const chosen = qaFolder("qa-files-");
  const papers: Record<string, Buffer | string> = {
    "kroki.png": PNG,
    "tutanak.pdf": "%PDF-1.4\n%%EOF\n",
  };
  const { app, page, folder } = await launchHost({ isOffline: true });
  await passFirstStart(page, { company: "Demir Yapı", isSample: true });
  const before = await payable(page);
  await files(page);
  for (const [name, content] of Object.entries(papers)) {
    const path = join(chosen, name);
    writeFileSync(path, content);
    await answerDialogs(app, { open: path, save: path });
    await button(page, "Dosya ekle").click();
    await said(page, name.replace(/\.[a-z]+$/, ""));
  }
  const older = backupsIn(folder);
  await app.close();
  const taken = backupsIn(folder).filter((name) => !older.includes(name));
  expect(taken).toHaveLength(1);

  const other = await launchHost();
  await passFirstStart(other.page, { company: "Başka", isSample: false });
  await answerDialogs(other.app, { open: taken[0] as string, save: chosen });
  await settings(other.page, "Yedekleme");
  await button(other.page, /Dosyadan geri yükle/).click();
  await button(other.page, "Yedeği seç").click();
  await expect(other.page.getByText("Yedek geri yüklendi.")).toBeVisible({
    timeout: 30_000,
  });
  await settings(other.page, "Firma");
  await expect(field(other.page, "Firma adı")).toHaveValue("Demir Yapı");
  await files(other.page);
  for (const name of Object.keys(papers))
    await said(other.page, name.replace(/\.[a-z]+$/, ""));
  await expect(other.page.getByText("Dosyası yok")).toHaveCount(0);
  expect(await payable(other.page)).toBe(before);
  await menu(other.page, "Bugün");
  await said(other.page, "4. hakediş onay bekliyor");

  // Everything is deleted: the program starts anew, with its ready lists and no contract.
  await settings(other.page, "Yedekleme");
  await button(other.page, "Tüm verileri sil").click();
  await button(dialog(other.page), "Devam et").click();
  await dialog(other.page)
    .getByRole("textbox", { name: /SİL yazın/ })
    .fill("SİL");
  await button(dialog(other.page), "Hepsini sil").click();
  await passFirstStart(other.page, { company: "Yeni Yapı", isSample: false });
  expect(await listed(other.page, "contract.contract")).toEqual([]);
  expect((await listed(other.page, "pricebook.unit")).length).toBeGreaterThan(
    5
  );
  expect(
    (await listed(other.page, "contract.deduction-template")).length
  ).toBeGreaterThan(5);
  await other.app.close();
});
