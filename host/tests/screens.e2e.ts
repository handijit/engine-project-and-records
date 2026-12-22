// The screens of the engine opened once over the sample in the built host: each draws, none says
// an error. Their pictures go to host/qa-report/screens; the gates themselves are qa.e2e.ts.
import { join } from "node:path";

import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

import { menu, openEstimate } from "./drive";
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
  await app.close();
  expect(errors).toEqual([]);
});
