import { test, expect, type Page } from "@playwright/test";
import { email, rate, towns } from "../../src/data/site";
import { expectAccessible, expectNoSidewaysScrolling } from "./checks";

const PAGES = ["/", "/sent/", "/no-such-page"];

const action = (page: Page) =>
  page
    .getByRole("region", { name: "Never think about that job again" })
    .getByRole("link", { name: "Book a free visit" });

test("the first screen says what Nick does, where and what it costs, with no error in the browser", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Never think about that job again");
  await expect(
    page.getByText(
      `I'm Nick, an AI and automation consultant for small businesses in ${towns[0]}, ${towns[1]} and ${towns[2]}. I find ` +
        "the simplest thing that gets a job to look after itself.",
      { exact: true },
    ),
  ).toBeVisible();
  await expect(page.getByText(`Then ${rate}, up to a cap you agree to first.`, { exact: true })).toBeVisible();
  expect(errors).toEqual([]);
});

test("on a phone the heading, the action and the rate show without scrolling", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeInViewport({ ratio: 1 });
  await expect(action(page)).toBeInViewport({ ratio: 1 });
  await expect(page.getByText(`Then ${rate}`)).toBeInViewport({ ratio: 1 });
});

test("on a phone the jobs and all the layers fit on one screen together", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  const jobs = (await page.getByRole("radiogroup", { name: "Example jobs" }).boundingBox())!;
  const layers = (await page.getByRole("list", { name: "Layers" }).boundingBox())!;
  expect(layers.y, "the layers come after the jobs").toBeGreaterThanOrEqual(jobs.y + jobs.height);
  // What the browser's own bars leave of the 844.
  expect(layers.y + layers.height - jobs.y).toBeLessThanOrEqual(700);
});

test("on a desktop the whole first screen shows without scrolling", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await expect(page.getByRole("region", { name: "Never think about that job again" })).toBeInViewport({ ratio: 1 });
  const jobs = (await page.getByRole("radiogroup", { name: "Example jobs" }).boundingBox())!;
  expect(jobs.x, "the jobs are at the right").toBeGreaterThan(720);
  expect(jobs.y + jobs.height, "and above the sorter").toBeLessThan(
    (await page.locator("[data-slot]").first().boundingBox())!.y,
  );
});

// On a phone a slot lies on its side.
test("the slots are as wide as the coins they take: a dime, nickel, quarter, loonie and toonie", async ({ page }) => {
  await page.goto("/");
  const gaps = await page.locator("[data-slot]").evaluateAll((slots) => {
    const upright = slots[0].getBoundingClientRect().height > slots[0].getBoundingClientRect().width;
    return slots.map((slot) => (upright ? slot.getBoundingClientRect().width : slot.getBoundingClientRect().height));
  });
  const MM = [18.03, 21.2, 23.88, 26.5, 28];
  // Each has the same room beside its coin, so the differences between them have the true ratios.
  const scale = (gaps[4] - gaps[0]) / (MM[4] - MM[0]);
  const room = gaps[0] - MM[0] * scale;
  expect(room / gaps[0], "the room beside the smallest coin").toBeLessThan(0.35);
  for (const [i, gap] of gaps.entries()) expect(gap).toBeCloseTo(MM[i] * scale + room, 1);
});

test("the action leads to an address to email", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 500 });
  await page.goto("/");
  const mail = page.getByRole("link", { name: email });
  await expect(mail).not.toBeInViewport();
  await action(page).click();
  await expect(mail).toBeInViewport({ ratio: 1 });
  await expect(mail).toHaveAttribute("href", `mailto:${email}`);
});

test("an unknown address answers 404 with a way back to the home page", async ({ page }) => {
  const answer = await page.goto("/no-such-page");
  expect(answer!.status()).toBe(404);
  await page.getByRole("link", { name: "Go to the home page" }).click();
  await expect(page).toHaveURL("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Never think about that job again");
});

for (const path of PAGES) {
  test(`${path} has no accessibility problem`, async ({ page }) => {
    // At rest: text that is still moving can read as low contrast.
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(path);
    await expectAccessible(page);
  });

  test(`${path} doesn't scroll sideways at any size`, async ({ page }) => {
    await page.goto(path);
    await expectNoSidewaysScrolling(page);
  });

  test(`${path} looks the same whether the visitor's system is light or dark`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
    await page.goto(path);
    const light = await page.screenshot({ fullPage: true });
    await page.emulateMedia({ colorScheme: "dark" });
    expect(light.equals(await page.screenshot({ fullPage: true })), "the two pictures are equal").toBe(true);
    // What the browser draws itself, such as a scroll bar, is for a dark page in both.
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme)).toBe("dark");
  });

  test(`${path} is in Canadian English, and in one typeface from the site itself`, async ({ page }) => {
    const fonts: string[] = [];
    page.on("request", (request) => {
      if (request.resourceType() === "font") fonts.push(request.url());
    });
    await page.goto(path);
    await expect(page.locator("html")).toHaveAttribute("lang", "en-CA");
    expect(fonts).toHaveLength(1);
    expect(new URL(fonts[0]).origin).toBe(new URL(page.url()).origin);
    const loaded = () => page.evaluate(() => [...document.fonts].map((f) => [f.family, f.display]));
    expect(await loaded()).toEqual([["Host Grotesk Variable", "optional"]]);
  });
}

test("nothing moves for a visitor who asks for reduced motion", async ({ page }) => {
  // The longest animation on the page, and how the jump to the contact section scrolls.
  const motion = () =>
    page.evaluate(() => ({
      longest: Math.max(0, ...document.getAnimations().map((a) => Number(a.effect!.getComputedTiming().endTime))),
      scroll: getComputedStyle(document.documentElement).scrollBehavior,
    }));
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/");
  expect((await motion()).scroll).toBe("smooth");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.reload();
  expect(await motion()).toEqual({ longest: 0, scroll: "auto" });
  const before = await action(page).boundingBox();
  await action(page).hover();
  await page.mouse.down();
  expect(await action(page).boundingBox()).toEqual(before);
});
