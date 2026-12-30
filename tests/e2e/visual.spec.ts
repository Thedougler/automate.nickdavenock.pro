// The look of the whole page, compared with the baselines in __screenshots__/ (docs/testing.md, "Visual baselines").
import { expect, test } from "@playwright/test";
import { openForPicture } from "./checks";

test("the whole page looks as it did", async ({ page }) => {
  await openForPicture(page);
  // One picture of a page at rest. `toHaveScreenshot` takes them until two are the same, within a time limit that a busy
  // runner exceeds with a page this long.
  const picture = await page.screenshot({ fullPage: true, animations: "disabled", caret: "hide", scale: "css" });
  expect(picture).toMatchSnapshot("page.png");
});
