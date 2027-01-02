// The one coin that goes down the page with the visitor, and lands as the full stop of each section's heading.
import { expect, test, type Page } from "@playwright/test";

const runner = (page: Page) => page.locator("[data-runner]");

/** Lets the coin land in the sorter at once. From then on the scroll can let it go. */
const settled = async (page: Page) => {
  await page.evaluate(() => {
    for (const animation of document.getAnimations()) animation.finish();
  });
  await expect(page.locator("main")).toHaveAttribute("data-run", "rail");
};

/** Scrolls once to each heading and once back to the top. Each time it stops the clock and steps through the fall, and says
 * where the coin is and what it touches. Runs in the page. */
async function ride() {
  const coin = document.querySelector("[data-runner]")!;
  const rail = document.querySelector<SVGPathElement>("[data-track] path")!;
  const origin = rail.ownerSVGElement!.getBoundingClientRect().top + scrollY;
  const slots = [...document.querySelectorAll("[data-stop]")];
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

  const at = () => {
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
      x,
      page: middle + scrollY,
      onRail: near || onOwn || onSlot,
      whole:
        middle - radius >= 0 &&
        middle + radius <= innerHeight &&
        x - radius >= 0 &&
        x + radius <= document.documentElement.clientWidth,
      covers: solid
        .filter(({ box }) => {
          const up = box.top + top - scrollY;
          const dx = x - Math.max(box.left, Math.min(x, box.right));
          const dy = middle - Math.max(up, Math.min(middle, up + box.height));
          return Math.hypot(dx, dy) < radius - 0.5;
        })
        .map(({ what }) => what),
    };
  };
  const fall = async (y: number) => {
    scrollTo({ top: y, behavior: "instant" });
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
    const flight = coin.getAnimations().find((animation) => animation.playState === "running");
    if (!flight) throw new Error(`the coin lies still after a scroll to ${y}`);
    flight.pause();
    const end = Number(flight.effect!.getComputedTiming().endTime);
    const seen = Array.from({ length: 41 }, (_, i) => {
      flight.currentTime = (end * i) / 40;
      return at();
    });
    flight.finish();
    await flight.finished;
    for (const animation of coin.getAnimations()) animation.finish(); // the rebound
    return { end, seen, rest: at() };
  };
  const middle = (slot: Element) => slot.getBoundingClientRect().y + scrollY;
  const falls = [];
  for (const slot of slots) {
    const { end, seen, rest } = await fall(middle(slot) - innerHeight / 2);
    const box = slot.getBoundingClientRect();
    const off = Math.hypot(box.x + box.width / 2 - rest.x, box.y + box.height / 2 + scrollY - rest.page);
    falls.push({ end, seen, off });
  }
  return { falls, back: await fall(0) };
}

test("after one scroll the coin falls by itself to the next heading, faster and faster, and back up to the sorter", async ({
  page,
}) => {
  await page.goto("/");
  await settled(page);
  const { falls, back } = await page.evaluate(ride);
  for (const [i, { end, seen, off }] of falls.entries()) {
    expect(off, `from the slot of heading ${i + 1}`).toBeLessThan(1);
    expect(end, "milliseconds of a fall").toBeLessThan(2000);
    const way = seen.slice(1).map((to, n) => Math.hypot(to.x - seen[n].x, to.page - seen[n].page));
    for (const moved of way.slice(1)) expect(moved, "it never waits on the way").toBeGreaterThan(0.3);
    expect(way.at(-2)!, "it lands faster than it left").toBeGreaterThan(3 * way[0]);
    expect(seen.at(-1)!.whole, "the visitor sees it land").toBe(true);
  }
  expect(back.rest.page).toBeCloseTo(falls[0].seen[0].page, 0);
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
  test(`at ${width} × ${height} the coin stays on the rail, and covers no text, field or button`, async ({ page }, {
    project,
  }) => {
    test.skip(project.name === "phone", "each width once");
    await page.setViewportSize({ width, height });
    await page.goto("/");
    // The coin with the longest way.
    await page.getByRole("radio", { name: "Type in supplier invoices" }).check({ force: true });
    await settled(page);
    const { falls, back } = await page.evaluate(ride);
    for (const [i, { seen }] of [...falls, back].entries())
      for (const { covers, onRail, page: y } of seen) {
        expect(covers, `what the coin covers on way ${i + 1}, at ${y}`).toEqual([]);
        expect(onRail, `on the rail on way ${i + 1}, at ${y}`).toBe(true);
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
  // How high it is above its slot, over the time that the rebound takes.
  const heights = await page.waitForFunction(() => {
    const coin = document.querySelector("[data-runner]")!;
    const rebound = coin
      .getAnimations()
      .find(({ effect }) => (effect as KeyframeEffect).getKeyframes().some((frame) => "translate" in frame));
    if (!rebound) return;
    rebound.pause();
    const end = Number(rebound.effect!.getComputedTiming().endTime);
    return [0, 0.33, 0.66, 0.83, 1].map((share) => {
      rebound.currentTime = end * share * 0.999;
      return -Number.parseFloat(getComputedStyle(coin).translate.split(" ")[1] ?? "0");
    });
  });
  await expect(headings.first()).toHaveCSS("color", INK);
  await expect(headings.nth(1)).toHaveCSS("color", MUTED);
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
  const { falls } = await page.evaluate(ride);
  for (const { seen } of falls) for (const { covers } of seen) expect(covers).toEqual([]);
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
