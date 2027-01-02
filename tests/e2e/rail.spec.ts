// The one coin that goes down the page with the visitor, and lands as the full stop of each section's heading.
import { expect, test, type Page } from "@playwright/test";

const SIZES = { desktop: { width: 1440, height: 900 }, phone: { width: 390, height: 844 } };
const runner = (page: Page) => page.locator("[data-runner]");

/** Lets the coin land in the sorter at once. From then on it goes with the scroll. */
const settled = async (page: Page) => {
  await page.evaluate(() => {
    const ownClock = document.getAnimations().filter(({ timeline }) => timeline === document.timeline);
    for (const animation of ownClock) animation.finish();
  });
  await expect(page.locator("main")).toHaveAttribute("data-run", "rail");
};

/** Scrolls through the page and back, and says at each position where the coin is and what it touches. Runs in the page. */
async function ride(step: number) {
  const coin = document.querySelector("[data-runner]")!;
  const rail = document.querySelector<SVGPathElement>("[data-track] path")!;
  const origin = rail.ownerSVGElement!.getBoundingClientRect().top + scrollY;
  const headings = [...document.querySelectorAll("h2")];
  const sorter = document.querySelector("[data-machine]")!;
  // Every line of text, and every field and button.
  const solid: { what: string; box: DOMRect }[] = [];
  const words = document.createTreeWalker(document.querySelector("main")!, NodeFilter.SHOW_TEXT);
  for (let node = words.nextNode(); node; node = words.nextNode()) {
    const parent = node.parentElement!;
    if (
      !node.textContent!.trim() ||
      parent.closest("script, style, .trap") ||
      !parent.checkVisibility({ visibilityProperty: true })
    )
      continue;
    const range = document.createRange();
    range.selectNodeContents(node);
    for (const box of range.getClientRects()) solid.push({ what: node.textContent!.trim(), box });
  }
  for (const control of document.querySelectorAll("form :is(input, textarea, button), .button"))
    if (!control.closest(".trap")) solid.push({ what: control.tagName, box: control.getBoundingClientRect() });
  const top = scrollY;

  const at = async (y: number) => {
    scrollTo({ top: y, behavior: "instant" });
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
    // The rebound of a coin that has just landed is over.
    for (const animation of document.getAnimations()) if (animation.timeline === document.timeline) animation.finish();
    const turned = coin.getBoundingClientRect();
    const x = turned.x + turned.width / 2;
    const middle = turned.y + turned.height / 2;
    // The box of a coin that is turned is wider than the coin.
    const radius =
      ((new DOMMatrix(getComputedStyle(coin).transform).a ** 2 +
        new DOMMatrix(getComputedStyle(coin).transform).b ** 2) **
        0.5 *
        (coin as HTMLElement).offsetWidth) /
      2;
    // On a narrow page it first comes down the sorter's own rail.
    const own = document.querySelector("[data-rail]")!.getBoundingClientRect();
    const onOwn = own.width < 10 && Math.abs(x - own.x - own.width / 2) < 2 && middle < own.bottom;
    const onSlot = [...document.querySelectorAll("[data-slot]")].some((slot) => {
      const box = slot.getBoundingClientRect();
      return x > box.left && x < box.right && middle > box.top && middle < box.bottom;
    });
    const near = [-1.5, 0, 1.5].some((dx) =>
      [-1.5, 0, 1.5].some((dy) => rail.isPointInStroke(new DOMPoint(x + dx, middle + scrollY - origin + dy))),
    );
    return {
      scroll: scrollY,
      x,
      y: middle,
      page: middle + scrollY,
      onRail: near || onOwn || onSlot,
      whole:
        middle - radius >= 0 &&
        middle + radius <= innerHeight &&
        x - radius >= 0 &&
        x + radius <= document.documentElement.clientWidth,
      sorterGone: sorter.getBoundingClientRect().bottom <= 0,
      covers: solid
        .filter(({ box }) => {
          const up = box.top + top - scrollY;
          const dx = x - Math.max(box.left, Math.min(x, box.right));
          const dy = middle - Math.max(up, Math.min(middle, up + box.height));
          return Math.hypot(dx, dy) < radius - 0.5;
        })
        .map(({ what }) => what),
      headings: headings.map((heading) => {
        const box = heading.getBoundingClientRect();
        const slot = heading.querySelector("[data-stop]")!.getBoundingClientRect();
        const centre = box.y + box.height / 2;
        return {
          inMiddle: centre >= innerHeight / 3 && centre <= (2 * innerHeight) / 3,
          off: Math.hypot(slot.x + slot.width / 2 - x, slot.y + slot.height / 2 - middle),
        };
      }),
    };
  };
  const end = document.documentElement.scrollHeight - document.documentElement.clientHeight;
  const down = [];
  for (let y = 0; y < end; y += step) down.push(await at(y));
  down.push(await at(end));
  const back = [];
  for (const { scroll } of down.filter((_, i) => i % 8 === 0).reverse()) back.push(await at(scroll));
  return { down, back };
}

test("the coin rolls down the rail with the visitor and rests at the end of each heading, and goes back the same way", async ({
  page,
}, { project }) => {
  await page.setViewportSize(SIZES[project.name as keyof typeof SIZES]);
  await page.goto("/");
  await settled(page);
  const { down, back } = await page.evaluate(ride, 30);

  for (const [i, { scroll, whole, sorterGone, headings }] of down.entries()) {
    for (const [h, { inMiddle, off }] of headings.entries())
      if (inMiddle) expect(off, `from the slot of heading ${h + 1} at ${scroll}`).toBeLessThan(1);
    if (sorterGone) expect(whole, `the whole coin is in the window at ${scroll}`).toBe(true);
    if (i) expect(down[i].page, `it never turns back, at ${scroll}`).toBeGreaterThanOrEqual(down[i - 1].page - 1);
  }
  expect(down.at(-1)!.headings[2].off, "it ends in the last slot").toBeLessThan(1);
  for (const point of back) {
    const before = down.find(({ scroll }) => scroll === point.scroll)!;
    expect(Math.hypot(point.x - before.x, point.y - before.y), `the same place at ${point.scroll}`).toBeLessThan(1);
  }
});

// The second is a phone on its side.
for (const [width, height] of [
  [320, 850],
  [844, 390],
  [768, 850],
  [960, 850],
  [1440, 850],
  [1920, 850],
]) {
  test(`at ${width} × ${height} the coin stays on the rail and in the window, and covers no text, field or button`, async ({
    page,
  }, { project }) => {
    test.skip(project.name === "phone", "each width once");
    await page.setViewportSize({ width, height });
    await page.goto("/");
    // The coin with the longest way.
    await page.getByRole("radio", { name: "Type in supplier invoices" }).check({ force: true });
    await settled(page);
    const { down } = await page.evaluate(ride, 40);
    for (const { scroll, covers, onRail, whole, sorterGone, headings } of down) {
      expect(covers, `what the coin covers at ${scroll}`).toEqual([]);
      // In the last slot it stays with its heading, above the form.
      if (sorterGone && headings[2].off > 1) expect(whole, `the whole coin is in the window at ${scroll}`).toBe(true);
      expect(onRail, `on the rail at ${scroll}`).toBe(true);
    }
  });
}

test("the coin lands with a rebound, and its heading lights up and stays lit", async ({ page }) => {
  const INK = "rgb(255, 255, 255)";
  const MUTED = "rgb(185, 216, 204)";
  await page.goto("/");
  await settled(page);
  const headings = page.getByRole("heading", { level: 2 });
  for (const heading of await headings.all()) await expect(heading).toHaveCSS("color", MUTED);

  await headings.first().evaluate((heading) => heading.scrollIntoView({ block: "center", behavior: "instant" }));
  await expect(headings.first()).toHaveCSS("color", INK);
  await expect(headings.nth(1)).toHaveCSS("color", MUTED);
  // How high it is above its slot, over the time that the rebound takes.
  const heights = await page.waitForFunction(() => {
    const coin = document.querySelector("[data-runner]")!;
    const rebound = coin.getAnimations().find(({ timeline }) => timeline === document.timeline);
    if (!rebound) return;
    rebound.pause();
    const end = Number(rebound.effect!.getComputedTiming().endTime);
    return [0, 0.33, 0.66, 0.83, 1].map((share) => {
      rebound.currentTime = end * share * 0.999;
      return -Number.parseFloat(getComputedStyle(coin).translate.split(" ")[1] ?? "0");
    });
  });
  const [start, high, low, again, rest] = (await heights.jsonValue())!;
  expect(high).toBeGreaterThan(3);
  expect(again).toBeGreaterThan(0.5);
  expect(again).toBeLessThan(high / 2);
  for (const down of [start, low, rest]) expect(down).toBeLessThan(0.5);

  await headings.last().evaluate((heading) => heading.scrollIntoView({ block: "center", behavior: "instant" }));
  for (const heading of await headings.all()) await expect(heading).toHaveCSS("color", INK);
});

test("where a browser breaks the heading earlier, the coin goes round the jobs under it", async ({ page }, {
  project,
}) => {
  test.skip(project.name === "phone", "only a wide page has them in its way");
  await page.goto("/");
  await page.addStyleTag({ content: "#own-systems h2 { max-width: 16rem }" });
  await settled(page);
  const { down } = await page.evaluate(ride, 40);
  for (const { scroll, covers } of down) expect(covers, `what the coin covers at ${scroll}`).toEqual([]);
});

test("the coin of the job picked last goes down the page, and no other shows", async ({ page }) => {
  await page.goto("/");
  await settled(page);
  for (const job of ["Type in supplier invoices", "Price custom work from photos"]) {
    const radio = page.getByRole("radio", { name: job });
    await radio.check({ force: true });
    await expect(page.locator("main"), "the coin is the sorter's again").toHaveAttribute("data-run", "sorter");
    await expect(page.locator("[data-coin]:visible")).toHaveCount(1);
    await expect(runner(page)).toBeHidden();
    await settled(page);
    await expect(page.locator("[data-picked]:visible")).toHaveCount(1);
    await expect(page.locator("[data-coin]:visible")).toHaveCount(0);
    await expect(runner(page).locator(`[data-picked="${await radio.inputValue()}"]`)).toBeVisible();
  }
});

/** How far the coin is from the slot of a heading. */
const off = (page: Page, heading: number) =>
  page.evaluate((heading) => {
    const middle = (element: Element) => {
      const { x, y, width, height } = element.getBoundingClientRect();
      return { x: x + width / 2, y: y + height / 2 };
    };
    const coin = middle(document.querySelector("[data-runner]")!);
    const slot = middle(document.querySelectorAll("[data-stop]")[heading]);
    return Math.hypot(coin.x - slot.x, coin.y - slot.y);
  }, heading);

test("a visitor who books while the coin still rolls in the sorter sees it roll to the last slot, and never jump back", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.locator("main")).toHaveAttribute("data-run", "sorter");
  await page.evaluate(() => document.getAnimations().forEach((animation) => animation.pause()));
  const way = await page.evaluateHandle(() => {
    const coin = document.querySelector("[data-runner]")!;
    const seen: { x: number; y: number }[] = [];
    const look = () => {
      // Its place on the rail. The rebound as it lands is a `translate` of its own.
      const { m41, m42 } = new DOMMatrix(getComputedStyle(coin).transform);
      const radius = (coin as HTMLElement).offsetWidth / 2;
      if (getComputedStyle(coin).visibility === "visible") seen.push({ x: m41 + radius, y: m42 + radius });
      requestAnimationFrame(look);
    };
    look();
    return seen;
  });
  await page.getByRole("link", { name: "Book a free visit" }).click();
  await expect.poll(() => off(page, 2)).toBeLessThan(1);
  const seen = await way.jsonValue();
  const slot = (await page.locator("[data-slot]").nth(3).boundingBox())!;
  const width = page.viewportSize()!.width;
  for (const [i, { x, y }] of seen.entries()) {
    if (i) expect(y, `at frame ${i} of ${seen.length}`).toBeGreaterThanOrEqual(seen[i - 1].y);
    // On a wide page its slot is the furthest to the right that it is.
    if (width >= 960) expect(x, `at frame ${i}, from its own slot`).toBeLessThanOrEqual(slot.x + slot.width);
  }
});

test("the coin still meets the slots after the form has grown and the window has changed its size", async ({
  page,
}) => {
  await page.goto("/");
  await settled(page);
  const toSecond = () =>
    page.evaluate(() => document.querySelectorAll("h2")[1].scrollIntoView({ block: "center", behavior: "instant" }));
  // As a visitor does by its corner.
  await page.getByLabel("Which job eats up your time?").evaluate((field) => (field.style.height = "2400px"));
  await toSecond();
  await expect.poll(() => off(page, 1)).toBeLessThan(1);
  await page.setViewportSize({ width: 800, height: 700 });
  await toSecond();
  await expect.poll(() => off(page, 1)).toBeLessThan(1);
});

test("a visitor who asks for less motion, and then for motion again, gets the one coin back in its slot", async ({
  page,
}) => {
  await page.goto("/");
  await settled(page);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(page.locator("[data-stop] [data-picked]:visible")).toHaveCount(3);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await expect(page.locator("main"), "the coin rolls in the sorter first").toHaveAttribute("data-run", "sorter");
  await settled(page);
  const coin = (await runner(page).boundingBox())!;
  const slot = (await page.locator("[data-slot]").nth(3).boundingBox())!;
  expect(coin.x + coin.width / 2).toBeGreaterThan(slot.x);
  expect(coin.x + coin.width / 2).toBeLessThan(slot.x + slot.width);
});

test.describe("at rest", () => {
  const expectCoinInEverySlot = async (page: Page) => {
    await page.goto("/");
    await page.getByRole("radio", { name: "Type in supplier invoices" }).check({ force: true });
    await expect(page.locator("[data-stop] [data-picked]:visible")).toHaveCount(3);
    await expect(page.locator('[data-stop] [data-picked="4"]:visible')).toHaveCount(3);
    await expect(page.locator("[data-coin]:visible")).toHaveCount(1);
    await expect(runner(page)).toBeHidden();
  };

  test("with reduced motion every slot has its coin and nothing moves", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await expectCoinInEverySlot(page);
    expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
  });

  test.describe("without JavaScript", () => {
    test.use({ javaScriptEnabled: false });
    test("every slot has its coin", ({ page }) => expectCoinInEverySlot(page));
  });
});
