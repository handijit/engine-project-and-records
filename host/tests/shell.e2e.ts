// The parts every program shares, driven in the built host as a user does.
import { readdirSync } from "node:fs";

import { CONSTRUCTION_CHANNELS } from "@handijitcom/engine-project-and-records";
import { expect, test } from "@playwright/test";

import {
  ask,
  button,
  menu,
  openContract,
  openEstimate,
  openMeasurement,
  openPayment,
  openUnpaid,
  settings,
  tab,
} from "./drive";
import { launchHost, launchReadOnlyHost, passFirstStart } from "./launch";

test("the shared parts work in the built host", async () => {
  const { app, page } = await launchHost();
  await passFirstStart(page, { company: "Demir Ticaret", isSample: false });

  await test.step("the company typed at the first start is in Ayarlar and is changed there", async () => {
    await settings(page, "Firma");
    await expect(page.getByRole("textbox", { name: /Firma adı/ })).toHaveValue(
      "Demir Ticaret"
    );
    await page
      .getByRole("textbox", { name: "İl", exact: true })
      .fill("Kocaeli");
    await page.getByRole("button", { name: "Kaydet" }).first().click();
    await expect(page.getByText("Firma bilgileri kaydedildi.")).toBeVisible();
  });

  await test.step("every menu item opens", async () => {
    await menu(page, "Raporlar");
    await expect(
      page.getByRole("heading", { name: "Raporlar" }).first()
    ).toBeVisible();
    await menu(page, "Bugün");
    await expect(
      page.getByRole("heading", { name: "Bugün" }).first()
    ).toBeVisible();
  });
  await app.close();
});

// A day's work is in a backup however the program is closed.
test("closing the program takes a backup", async () => {
  const { app, page, folder } = await launchHost();
  await passFirstStart(page, { company: "Demir Ticaret", isSample: false });
  const backups = (): string[] =>
    readdirSync(folder, { recursive: true, encoding: "utf8" }).filter((name) =>
      /backups[\\/][^\\/]+\.zip$/.test(name)
    );
  const before = backups().length;
  await app.close();
  expect(backups().length).toBeGreaterThan(before);
});

// ORTAK section 11: without a valid license every write is greyed and says why; reading, printing,
// exports and backups stay open. The engine adds its own writes here: a write without `isWrite`
// on a page's action, or a dialog that is not `WriteFormDialog`, stays open and fails.
test("the program is read-only while its license is not valid", async () => {
  const { app, page } = await launchReadOnlyHost("Demir Ticaret");
  await settings(page, "Firma");
  const save = page.getByRole("button", { name: "Kaydet" }).first();
  await expect(save).toBeDisabled();
  await save.locator('xpath=ancestor::*[@tabindex="0"][1]').focus();
  await expect(page.getByRole("tooltip")).toBeVisible();
  await settings(page, "Yedekleme");
  await expect(
    page.getByRole("button", { name: "Şimdi yedek al" })
  ).toBeEnabled();
  // The engine's own writes. By its words: a greyed button may draw its reason beside them.
  const greyed = (name: string) =>
    expect(
      page.getByRole("button").filter({ hasText: name }).first()
    ).toBeDisabled();
  const open = (name: string) => expect(button(page, name)).toBeEnabled();
  const greyedItems = async (names: readonly string[]): Promise<void> => {
    await button(page, "Diğer işlemler").click();
    for (const name of names)
      await expect(
        page.getByRole("menuitem").filter({ hasText: name }).first()
      ).toBeDisabled();
    await page.keyboard.press("Escape");
  };
  await menu(page, "Bugün");
  await greyed("Ataşman gir");
  await openContract(page);
  await greyedItems(["Durumu değiştir", "Sil"]);
  await greyed("Şablonu uygula");
  await greyed("Kesinti ekle");
  await tab(page, "Taşeronlar");
  await greyed("Taşeron sözleşmesi aç");
  await openMeasurement(page);
  await greyed("Onayla");
  await greyed("İade et");
  await greyedItems(["Bilgileri düzenle", "Sil"]);
  await open("Föyü yazdır");
  await tab(page, "Kroki ve fotoğraflar");
  await greyed("Dosya ekle");
  await openPayment(page);
  await greyed("Onayla");
  await greyedItems(["Dönemi değiştir", "Sil"]);
  await open("Taslağı yazdır");
  await tab(page, "Kesintiler");
  await greyed("Kesileni iade et");
  await openEstimate(page);
  await greyedItems([
    "Revizyon aç",
    "Yeniden fiyatla",
    "Sözleşmeye aktar",
    "Pozları dosyadan al",
  ]);
  await openUnpaid(page);
  await greyed("Önceki hakedişleri gir");

  // The screens those buttons open have no other way in: the search opens records alone, whose own
  // buttons are greyed too, and the way back leads to what was open.
  const WRITING =
    /^(Yeni sözleşme|Yeni taşeron sözleşmesi|Önceki hakedişler|Keşfi dosyadan al)$/;
  const elsewhere = () =>
    expect(page.getByRole("heading", { name: WRITING })).toHaveCount(0);
  for (const text of ["yeni sözleşme", "taşeron", "önceki", "dosyadan", "okul"])
    for (const { kind } of await ask<readonly { kind: string }[]>(
      page,
      "shell.search",
      { text }
    ))
      expect(["contract", "estimate", "item", "measurement"]).toContain(kind);
  const search = page.getByPlaceholder(/keşif ya da poz ara/);
  await search.fill("KŞF-000001");
  await page.getByRole("option").first().waitFor();
  await search.press("Enter");
  await page.getByRole("tab", { name: /Revizyonlar/ }).waitFor();
  await greyedItems(["Sözleşmeye aktar", "Pozları dosyadan al"]);
  for (const key of ["Control+n", "Alt+n", "Control+Enter", "Alt+ArrowLeft"]) {
    await page.keyboard.press(key);
    await elsewhere();
  }

  // Whatever asks for it, main refuses every write there is, before it is read.
  const refusals = await page.evaluate((channels) => {
    const { invoke } = (
      globalThis as unknown as {
        desktop: {
          invoke: Record<string, (message: unknown) => Promise<unknown>>;
        };
      }
    ).desktop;
    return Promise.all(
      channels.map(async (channel) => {
        const sent = (await invoke["program:invoke"]?.({
          channel,
          input: {},
        })) as { code?: string; value?: { code?: string } };
        return [channel, sent.code ?? sent.value?.code] as const;
      })
    );
  }, CONSTRUCTION_CHANNELS.writes);
  expect(refusals.filter(([, code]) => code !== "READ_ONLY")).toEqual([]);
  expect(refusals.map(([channel]) => channel)).toEqual(
    expect.arrayContaining([
      "contract.contract:save",
      "contract.importPriorCumulatives",
      "estimate.toContract",
      "estimate.line:import-commit",
    ])
  );
  await app.close();
});
