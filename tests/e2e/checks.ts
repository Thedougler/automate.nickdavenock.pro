import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";

export async function expectAccessible(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"])
    .analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.help} (${v.nodes.length})`)).toEqual([]);
}

export async function expectNoSidewaysScrolling(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow, "pixels to scroll sideways").toBeLessThanOrEqual(0);
}

/** Opens the home page as it looks at rest, in light mode, for a picture of it. */
export async function openForPicture(page: Page) {
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  // With `font-display: optional`, a busy runner can miss the moment in which the font may still appear, and then keeps the
  // fallback, which wraps differently. The picture is of the look, not of the loading, so here the page waits for the font.
  await page.route("/", async (route) => {
    const answer = await route.fetch();
    const html = await answer.text();
    expect(html).toContain("font-display:optional");
    await route.fulfill({ response: answer, body: html.replace("font-display:optional", "font-display:block") });
  });
  await page.goto("/");
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
}
