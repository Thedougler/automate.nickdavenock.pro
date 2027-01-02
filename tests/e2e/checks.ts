import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";

export async function expectAccessible(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"])
    .analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.help} (${v.nodes.length})`)).toEqual([]);
}

export async function expectNoSidewaysScrolling(page: Page) {
  for (const width of [320, 390, 768, 1440, 1920]) {
    await page.setViewportSize({ width, height: 800 });
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow, `pixels to scroll sideways at a width of ${width}`).toBeLessThanOrEqual(0);
  }
}

/** The contrast of two colours as the browser reports them, `rgb(r, g, b)`.
 * https://www.w3.org/TR/WCAG22/#dfn-contrast-ratio */
export function contrast(a: string, b: string): number {
  const [light, dark] = [a, b]
    .map((color) => {
      const [red, green, blue] = color.match(/[\d.]+/g)!.map((part) => {
        const value = Number(part) / 255;
        return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
    })
    .sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

/** Opens the home page as it looks at rest, for a picture of it. */
export async function openForPicture(page: Page) {
  await page.emulateMedia({ reducedMotion: "reduce" });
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
