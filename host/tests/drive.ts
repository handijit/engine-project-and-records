// What every host test does: go to a menu item or a settings section, answer the file dialogs.
import type { ElectronApplication, Page } from "@playwright/test";

/** Answers the system's file dialogs, which no test can click. */
export const answerDialogs = (
  app: ElectronApplication,
  paths: { open: string; save: string }
) =>
  app.evaluate(({ dialog }, { open, save }) => {
    dialog.showOpenDialog = () =>
      Promise.resolve({ canceled: false, filePaths: [open] });
    dialog.showSaveDialog = () =>
      Promise.resolve({ canceled: false, filePath: save });
  }, paths);

export const menu = (page: Page, name: string) =>
  page.getByRole("link", { name, exact: true }).first().click();

export const settings = async (page: Page, section: string): Promise<void> => {
  await menu(page, "Ayarlar");
  await page
    .getByRole("navigation", { name: "Ayar bölümleri" })
    .getByRole("button", { name: section, exact: true })
    .click();
};

/** Opens the sample's main contract. */
export const openContract = async (page: Page): Promise<void> => {
  await menu(page, "Sözleşmeler");
  await page.getByText("24 derslikli okul binası").first().click();
  await page.getByRole("tab", { name: "İş programı" }).waitFor();
};

/** Opens the sample's estimate being worked on. */
export const openEstimate = async (page: Page): Promise<void> => {
  await menu(page, "Keşifler");
  await page.getByText("KŞF-000001").first().click();
  await page.getByRole("tab", { name: /Revizyonlar/ }).waitFor();
};

/** Opens a measurement of the sample that waits for its check. */
export const openMeasurement = async (page: Page): Promise<void> => {
  await menu(page, "Ataşmanlar");
  await page.getByRole("tab", { name: /Kontrolde/ }).click();
  await page.getByText("13,5 cm tuğla duvar").first().click();
  await page.getByRole("tab", { name: "Ölçüler" }).waitFor();
};

/** Opens the sample's payment that waits for its approval. */
export const openPayment = async (page: Page): Promise<void> => {
  await menu(page, "Hakedişler");
  await page.getByRole("tab", { name: /Hesaplandı/ }).click();
  await page.getByText("24 derslikli okul binası").first().click();
  await page.getByRole("tab", { name: "Yapılan işler" }).waitFor();
};

/** Opens the sample's electric subcontract, which has no payment yet. */
export const openUnpaid = async (page: Page): Promise<void> => {
  await menu(page, "Sözleşmeler");
  await page
    .getByText(/elektrik/i)
    .first()
    .click();
  await page.getByRole("tab", { name: "Hakedişler" }).click();
  await page.getByRole("button", { name: "Önceki hakedişleri gir" }).waitFor();
};
