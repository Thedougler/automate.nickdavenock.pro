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
      `I'm Nick. I help small businesses in ${towns[0]}, ${towns[1]} and ${towns[2]} get repetitive jobs to look after ` +
        "themselves. Sometimes that takes software, sometimes a simple timer. Often it doesn't need AI.",
      { exact: true },
    ),
  ).toBeVisible();
  await expect(page.getByText(`Then ${rate}, with a cap you agree first.`, { exact: true })).toBeVisible();
  expect(errors).toEqual([]);
});

test("on a phone the heading, the action and the rate show without scrolling", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeInViewport({ ratio: 1 });
  await expect(action(page)).toBeInViewport({ ratio: 1 });
  await expect(page.getByText(`Then ${rate}`)).toBeInViewport({ ratio: 1 });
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
  for (const colorScheme of ["light", "dark"] as const) {
    test(`${path} has no accessibility problem in ${colorScheme} mode`, async ({ page }) => {
      // At rest: text that is still moving can read as low contrast.
      await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
      await page.goto(path);
      await expectAccessible(page);
    });
  }

  test(`${path} doesn't scroll sideways at 320 pixels`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 700 });
    await page.goto(path);
    await expectNoSidewaysScrolling(page);
  });

  test(`${path} is dark when the visitor's system is`, async ({ page }) => {
    const lightness = () =>
      page.evaluate(() => {
        const [r, g, b] = getComputedStyle(document.body).backgroundColor.match(/\d+/g)!.map(Number);
        return (r + g + b) / 3;
      });
    await page.emulateMedia({ colorScheme: "light" });
    await page.goto(path);
    expect(await lightness()).toBeGreaterThan(200);
    await page.emulateMedia({ colorScheme: "dark" });
    expect(await lightness()).toBeLessThan(50);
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
