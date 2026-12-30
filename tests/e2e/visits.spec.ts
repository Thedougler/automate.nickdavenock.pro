// How Nick counts visits: the page's reports reach the server's metrics, with no cookie.
import { randomBytes } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";

/** The metrics listener of this size's own server (playwright.config.ts). */
async function metrics(page: Page) {
  const admin = new URL(test.info().project.use.baseURL!);
  admin.port = String(Number(admin.port) + 1);
  admin.pathname = "/metrics";
  return (await page.request.get(admin.href)).text();
}

test("a visit shows in the metrics, by where the visitor came from, and sets no cookie", async ({ page }) => {
  // A site of its own, so that no other test's visit counts here.
  const site = `site-${randomBytes(4).toString("hex")}.example`;
  // The server counts a report before it answers.
  const counted = page.waitForResponse("**/api/rum");
  await page.goto("/", { referer: `https://www.${site}/a-post` });
  expect((await counted).status()).toBe(204);
  const device = test.info().project.name;
  expect(await metrics(page)).toContain(
    `automate_page_views_total{country="unknown",device="${device}",referrer="${site}"} 1\n`,
  );
  expect(await page.context().cookies()).toEqual([]);
});

test("the page reports each speed measurement, and the server takes it", async ({ page }) => {
  const taken = new Map<string, number>();
  page.on("response", (response) => {
    if (new URL(response.url()).pathname !== "/api/rum") return;
    const report = response.request().postDataJSON() as { kind: string; name?: string };
    if (report.kind === "vital") taken.set(report.name!, response.status());
  });
  await page.goto("/");
  await page.getByLabel("Your name").click(); // ends the wait for the largest paint, and is an interaction to measure
  // The browser times an interaction with the frame after it, and web-vitals reads that in the next idle moment.
  await page.evaluate(async () => {
    await new Promise<unknown>((timed) =>
      new PerformanceObserver(timed).observe({ type: "first-input", buffered: true }),
    );
    await new Promise<unknown>((idle) => requestIdleCallback(idle));
  });
  // The visitor leaves, which settles the rest. A page in a test is never hidden by itself.
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { value: "hidden" });
    document.dispatchEvent(new Event("visibilitychange", { bubbles: true }));
  });
  await expect
    .poll(() => Object.fromEntries([...taken].sort()))
    .toEqual({ CLS: 204, FCP: 204, INP: 204, LCP: 204, TTFB: 204 });
});
