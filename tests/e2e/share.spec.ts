// What a search result and a shared link say, and what the page costs to open.
import { expect, test } from "@playwright/test";
import { towns } from "../../src/data/site";

test(`the title says what Nick is, and the title and the description name ${towns[0]} and the Comox Valley`, async ({
  page,
}) => {
  await page.goto("/");
  expect(await page.title()).toMatch(/^AI and automation consultant, /);
  const description = await page.locator("meta[name=description]").getAttribute("content");
  for (const text of [await page.title(), description]) {
    expect(text).toContain(towns[0]);
    expect(text).toContain("the Comox Valley");
  }
  // What a search result shows before it cuts the text off.
  expect((await page.title()).length).toBeLessThanOrEqual(60);
  expect(description!.length).toBeLessThanOrEqual(160);
});

test("a shared link has a preview that states the offer, with an image that the server has", async ({ page }) => {
  await page.goto("/");
  const meta = async (name: string) => {
    const tag = page.locator(`meta[property="${name}"], meta[name="${name}"]`);
    await expect(tag, name).toHaveCount(1);
    return (await tag.getAttribute("content"))!;
  };
  expect(await meta("og:title")).toBe(await page.title());
  expect(await meta("og:description")).toBe(await page.locator("meta[name=description]").getAttribute("content"));
  expect(await meta("og:url")).toBe("https://automate.nickdavenock.pro/");
  await expect(page.locator("link[rel=canonical]")).toHaveAttribute("href", "https://automate.nickdavenock.pro/");
  expect(await meta("og:type")).toBe("website");
  expect(await meta("twitter:card")).toBe("summary_large_image");
  const alt = await meta("og:image:alt");
  expect(alt).toContain("Never think about that job again");
  for (const town of towns) expect(alt).toContain(town);

  const image = new URL(await meta("og:image"));
  expect(image.origin).toBe("https://automate.nickdavenock.pro");
  const answer = await page.request.get(image.pathname);
  expect([answer.status(), answer.headers()["content-type"]]).toEqual([200, "image/png"]);
  // A PNG has its width and height at these places.
  const png = await answer.body();
  const size = [png.readUInt32BE(16), png.readUInt32BE(20)].map(String);
  expect(size).toEqual(["1200", "630"]);
  expect(size).toEqual([await meta("og:image:width"), await meta("og:image:height")]);
});

test("only the home page has a preview", async ({ page }) => {
  for (const path of ["/sent/", "/no-such-page"]) {
    await page.goto(path);
    await expect(page.locator("[property^='og:'], link[rel=canonical]")).toHaveCount(0);
  }
});

test("the first load is at or under 350 kB", async ({ page }) => {
  const loads: Promise<number>[] = [];
  page.on("request", (request) => {
    if (request.method() !== "GET") return; // the reports of the visit
    loads.push(request.sizes().then((size) => size.responseHeadersSize + size.responseBodySize));
  });
  await page.goto("/"); // until the load event, which waits for the scripts, the styles and the font
  await page.evaluate(() => new Promise<unknown>((idle) => requestIdleCallback(idle))); // and what the scripts ask for
  const bytes = (await Promise.all(loads)).reduce((sum, size) => sum + size, 0);
  test.info().annotations.push({ type: "first load", description: `${bytes} bytes in ${loads.length} requests` });
  expect(loads.length).toBeGreaterThan(2);
  expect(bytes).toBeLessThanOrEqual(350_000);
});
