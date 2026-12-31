// What every host test does: go to a menu item or a settings section, answer the file dialogs.
import { expect } from "@playwright/test";
import type { ElectronApplication, Locator, Page } from "@playwright/test";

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

/** Goes to a menu item from any screen: one left half filled asks first, and is left. */
export const leaveTo = async (page: Page, name: string): Promise<void> => {
  const link = page.getByRole("link", { name, exact: true }).first();
  const leave = page.getByRole("button", { name: "Sil ve çık" });
  // A screen under the same item leaves its mark on the menu: only the question can tell then.
  const isUnder = (await link.getAttribute("aria-current")) === "page";
  await link.click();
  if (isUnder)
    await leave.waitFor({ timeout: 300 }).catch(() => {
      // No question came: nothing was half filled.
    });
  else
    await expect
      .poll(
        async () =>
          (await leave.isVisible()) ||
          (await link.getAttribute("aria-current")) === "page"
      )
      .toBe(true);
  if (await leave.isVisible()) await leave.click();
};

export const settings = async (page: Page, section: string): Promise<void> => {
  await leaveTo(page, "Ayarlar");
  await page
    .getByRole("navigation", { name: "Ayar bölümleri" })
    .getByRole("button", { name: section, exact: true })
    .click();
};

// A record comes back on the tab it was left on: every opener goes to its first.
/** Goes to a record's first tab; what an earlier press left half written on another is dropped. */
const firstTab = async (page: Page, name: RegExp): Promise<void> => {
  const first = page.getByRole("tab", { name }).first();
  const leave = page.getByRole("button", { name: "Sil ve çık" });
  await first.click();
  await expect
    .poll(
      async () =>
        (await leave.isVisible()) ||
        (await first.getAttribute("aria-selected")) === "true"
    )
    .toBe(true);
  if (await leave.isVisible()) await leave.click();
};

/** The sample's main contract. */
const MAIN = "24 derslikli okul binası";
/** The main contract is running when an earlier press gave it another state. */
const awaitContract = async (page: Page): Promise<void> => {
  const main = (await listed(page, "contract.contract")).find(
    ({ role }) => role === "main"
  );
  if (main === undefined || main["status"] === "active") return;
  await leaveTo(page, "Bugün");
  await ask(page, "contract.status", {
    contract: main.id,
    status: "active",
    on: new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Istanbul" }),
  });
};
/** Opens the sample's main contract. */
export const openContract = async (page: Page): Promise<void> => {
  await awaitContract(page);
  await leaveTo(page, "Sözleşmeler");
  await page.getByRole("tab", { name: /^Devam eden/ }).click();
  await openRow(page, MAIN);
  await page.getByRole("tab", { name: "İş programı" }).waitFor();
  await firstTab(page, /^Özet/);
};

/** Opens the sample's estimate being worked on. */
export const openEstimate = async (page: Page): Promise<void> => {
  await leaveTo(page, "Keşifler");
  await page.getByRole("tab", { name: /^Taslak/ }).click();
  await openRow(page, "KŞF-000001");
  await page.getByRole("tab", { name: /Revizyonlar/ }).waitFor();
  await firstTab(page, /^Pozlar/);
};

/** The work whose measurement is opened. */
const MEASURED = "13,5 cm tuğla duvar";
/** Sends the measurement back to its check when an earlier press approved or returned it. */
const awaitCheck = async (page: Page): Promise<void> => {
  const rows = (await listed(page, "measurement.measurement")).filter((row) =>
    String(row["line_description"]).startsWith(MEASURED)
  );
  if (rows.some(({ status }) => status === "in_review")) return;
  const row = rows.find(({ is_in_payment }) => is_in_payment !== true);
  if (row === undefined) throw new Error(`no measurement of ${MEASURED}`);
  // The list is read when it is opened: the program stands elsewhere meanwhile.
  await leaveTo(page, "Bugün");
  if (row["status"] === "approved")
    await ask(page, "measurement.review", {
      isApproved: false,
      ids: [row.id],
      note: "Yeniden bakılacak.",
    });
  await ask(page, "measurement.submit", { id: row.id });
};

/** Opens a measurement of the sample that waits for its check. */
export const openMeasurement = async (page: Page): Promise<void> => {
  await awaitCheck(page);
  await leaveTo(page, "Ataşmanlar");
  await page.getByRole("tab", { name: /Onay bekleyen/ }).click();
  await openRow(page, MEASURED);
  await firstTab(page, /^Ölçüler/);
};

/** Takes the last approval back when an earlier press approved the payment that waited. */
const awaitPayment = async (page: Page): Promise<void> => {
  const rows = await listed(page, "payment.payment");
  if (rows.some(({ status }) => status !== "approved")) return;
  const main = (await listed(page, "contract.contract")).find(
    ({ role }) => role === "main"
  );
  const last = rows
    .filter(({ contract }) => contract === main?.id)
    .sort((a, b) => Number(b["no"]) - Number(a["no"]))[0];
  if (last === undefined) throw new Error(`no payment of ${MAIN}`);
  await leaveTo(page, "Bugün");
  await ask(page, "payment.approve.reverse", { id: last.id });
};

/** Opens the sample's payment that waits for its approval. */
export const openPayment = async (page: Page): Promise<void> => {
  await awaitPayment(page);
  await leaveTo(page, "Hakedişler");
  await page.getByRole("tab", { name: /Onay bekleyen/ }).click();
  await openRow(page, MAIN);
  await page.getByRole("tab", { name: "Yapılan işler" }).waitFor();
  await firstTab(page, /^Özet/);
};

/** Opens the sample's electric subcontract, which has no payment yet. */
export const openUnpaid = async (page: Page): Promise<void> => {
  await leaveTo(page, "Sözleşmeler");
  await page.getByRole("tab", { name: /^Devam eden/ }).click();
  await openRow(page, /elektrik/i);
  await page.getByRole("tab", { name: "Hakedişler" }).click();
  await page.getByRole("button", { name: "Önceki hakedişleri gir" }).waitFor();
};

export const button = (page: Page | Locator, name: string | RegExp) =>
  page.getByRole("button", { name, exact: typeof name === "string" }).first();
export const dialog = (page: Page) => page.getByRole("dialog").last();
export const tab = (page: Page, name: string | RegExp) =>
  page.getByRole("tab", { name }).first().click();
export const more = async (page: Page, name: string): Promise<void> => {
  await button(page, "Diğer işlemler").click();
  await page.getByRole("menuitem", { name, exact: true }).click();
};
/** Opens the record of the row with `text`, by its first cell. */
export const openRow = (page: Page, text: string | RegExp): Promise<void> =>
  page
    .getByRole("row", { name: text })
    .first()
    .getByRole("cell")
    .first()
    .click();
export const said = (page: Page, text: string | RegExp) =>
  expect(page.getByText(text).filter({ visible: true }).first()).toBeVisible();
export const closed = (page: Page) =>
  expect(page.getByRole("dialog")).toHaveCount(0);

/** A field by its label, a required one's star left out. */
export const field = (scope: Page | Locator, name: string) =>
  scope
    .getByLabel(
      new RegExp(
        `^${name.replace(/[()?.%/]/g, "\\$&")}\\s*\\*?\\s*(\\(zorunlu\\))?$`
      )
    )
    .filter({ visible: true })
    .first();

/** Takes an option of a searched choice from the keyboard. */
export const choose = async (
  page: Page,
  scope: Page | Locator,
  label: string,
  text: string
): Promise<void> => {
  const choice = scope.getByRole("combobox", { name: new RegExp(`^${label}`) });
  // The box is typed in; what stood in it goes. A short list is a button.
  if (await choice.evaluate((node) => node.tagName === "INPUT"))
    await choice.fill(text);
  else {
    await choice.focus();
    await page.keyboard.press("Enter");
    await page.keyboard.type(text);
  }
  await expect(page.getByRole("option").first()).toContainText(text);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("listbox")).toHaveCount(0);
  // The box that is typed in holds its value, a button shows it.
  await expect
    .poll(() =>
      choice.evaluate((node) =>
        node instanceof HTMLInputElement ? node.value : node.textContent
      )
    )
    .toContain(text);
};

type Answer = {
  readonly ok?: boolean;
  readonly value?: unknown;
  readonly row?: unknown;
};

/**
 * Asks for an operation over the page's own bridge, as a screen does: the records a task needs
 * before its own steps. A refusal fails the test.
 */
export const ask = async <T>(
  page: Page,
  channel: string,
  input: object = {}
): Promise<T> => {
  const sent = (await page.evaluate(
    (message) =>
      (
        globalThis as unknown as {
          desktop: { invoke: Record<string, (message: unknown) => unknown> };
        }
      ).desktop.invoke["program:invoke"]?.(message),
    { channel, input }
  )) as Answer;
  // The bridge's own envelope holds the operation's answer.
  const answer = (sent.value ?? sent) as Answer;
  if (sent.ok === false || answer.ok === false)
    throw new Error(`${channel}: ${JSON.stringify(sent)}`);
  return (answer.ok === true ? (answer.row ?? answer.value) : answer) as T;
};

export type Kept = {
  readonly id: string;
  readonly version: number;
  readonly [field: string]: unknown;
};
/** The records of a list, as a screen reads them. */
export const listed = async (
  page: Page,
  channel: string,
  query: object = {}
): Promise<readonly Kept[]> =>
  (
    await ask<{ rows: readonly Kept[] }>(page, `${channel}:list`, {
      limit: 200,
      ...query,
    })
  ).rows;

/** The year of the sample's price list: the sample follows the day, in Istanbul as the program does. */
export const thisYear = (): number =>
  Number(
    new Date()
      .toLocaleDateString("sv-SE", { timeZone: "Europe/Istanbul" })
      .slice(0, 4)
  );
