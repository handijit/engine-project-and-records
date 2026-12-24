// What a user reads while a large file opens: the window is never empty and shows nothing wrong.
import { expect, test } from "@playwright/test";
import type { ElectronApplication } from "@playwright/test";

import { launchHost, passFirstStart } from "./launch";

/** Every answer of the data process comes this late (ms), as behind a large file's first work. */
const LATE = 2500;

type Handler = (...args: readonly unknown[]) => unknown;

const slowDown = (app: ElectronApplication, late: number): Promise<void> =>
  app.evaluate(({ ipcMain }, wait) => {
    const { _invokeHandlers: handlers } = ipcMain as unknown as {
      readonly _invokeHandlers: Map<string, Handler>;
    };
    for (const [channel, handler] of [...handlers.entries()])
      handlers.set(channel, async (...args) => {
        const answer = await handler(...args);
        await new Promise((resolve) => setTimeout(resolve, wait));
        return answer;
      });
  }, late);

test("a file that opens slowly says so until the day is on screen", async () => {
  test.setTimeout(120_000);
  const first = await launchHost();
  await passFirstStart(first.page, { company: "Demir İnşaat", isSample: true });
  await first.app.close();
  const { app, page } = await launchHost({ folder: first.folder });
  const heading = page.getByRole("heading", { name: "Bugün" }).first();
  await heading.waitFor();
  await slowDown(app, LATE);
  await page.reload();
  await expect(page.getByText("Gün hazırlanıyor…")).toBeVisible({
    timeout: 30_000,
  });
  await expect(heading).toBeVisible({ timeout: 30_000 });
  await app.close();
});
