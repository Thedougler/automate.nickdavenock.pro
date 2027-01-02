import { expect, test, type Page, type TestInfo } from "@playwright/test";

// The coin sorter on the home page. Six example jobs; each has one line per layer up to the layer that fits it, and the
// coin of the picked job rolls past the layers that fall short and drops into the first layer that fits.
const LAYERS = ["Change the setup", "A device", "A setting", "Software", "AI", "None of them"];
const GOLD = "rgb(242, 193, 75)";
// Sampled every 20 ms of the animations' own clock, frozen so that no test waits for time.
const STEP_MS = 20;

// The job at index i fits layer i: it has one line for each layer from the first to that one.
const JOBS = [
  { job: "Notice that stock is low", lines: ["Two bins. When the front one is empty, reorder."] },
  {
    job: "Turn off the lights and signs",
    lines: ["Someone still has to remember.", "A timer. No software to break."],
  },
  {
    job: "Remind customers about appointments",
    lines: [
      "A note still needs someone to read it.",
      "It can't know who's booked.",
      "Your booking tool may already do it. Turn it on.",
    ],
  },
  {
    job: "Copy web orders into the accounts",
    lines: [
      "Someone still types them in.",
      "No device can read an order.",
      "Your two programs don't talk.",
      "The fields are the same every time, so fixed rules can copy them.",
    ],
  },
  {
    job: "Type in supplier invoices",
    lines: [
      "Someone still types them in.",
      "No device can read an invoice.",
      "Your accounts can't read them.",
      "Every supplier's looks different.",
      "AI reads them. Fixed rules check that the totals add up.",
    ],
  },
  {
    job: "Price custom work from photos",
    lines: [
      "Every job is different.",
      "Every job is different.",
      "Nothing you own can judge it.",
      "No rule covers it.",
      "It can guess, and be wrong.",
      "Keep doing it yourself. One bad quote can wipe out the savings.",
    ],
  },
];

type Box = { x: number; y: number; width: number; height: number };

const group = (page: Page) => page.getByRole("radiogroup", { name: "Example jobs" });
const radio = (page: Page, job: string) => group(page).getByRole("radio", { name: job });
const layers = (page: Page) => page.getByRole("list", { name: "Layers" }).getByRole("listitem");
const statusOf = (index: number) => `${LAYERS[index]}. ${JOBS[index].lines[index]}`;
const slot = (page: Page, index: number) => page.locator("[data-slot]").nth(index);

const inside = (a: Box, b: Box, tolerance = 1) =>
  a.x >= b.x - tolerance &&
  a.y >= b.y - tolerance &&
  a.x + a.width <= b.x + b.width + tolerance &&
  a.y + a.height <= b.y + b.height + tolerance;
const overlaps = (a: Box, b: Box) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
const centre = (box: Box, axis: "x" | "y") => (axis === "x" ? box.x + box.width / 2 : box.y + box.height / 2);
const extent = (box: Box, axis: "x" | "y") => (axis === "x" ? box.width : box.height);

type Sample = { t: number; coins: number[]; coin: Box | null; lines: number[][] };
type Trace = { end: number; slots: Box[]; samples: Sample[] };

/** Pauses every animation of the page, then steps them together to the end of the longest one. Runs in the page. */
function stepMotion(stepMs: number): Trace {
  // The lines of the job before fade out on their own.
  for (const a of document.getAnimations()) if (a instanceof CSSTransition) a.finish();
  const animations = document.getAnimations();
  for (const animation of animations) animation.pause();
  const end = Math.max(0, ...animations.map((a) => Number(a.effect!.getComputedTiming().endTime)));
  if (!Number.isFinite(end)) throw new Error("an animation on the page never ends");
  const shown = (element: Element) => {
    const style = getComputedStyle(element);
    return style.display !== "none" && style.visibility !== "hidden";
  };
  const rect = (element: Element) => {
    const r = element.getBoundingClientRect();
    return { x: r.x, y: r.y, width: r.width, height: r.height };
  };
  const coins = [...document.querySelectorAll("[data-coin]")];
  const slots = [...document.querySelectorAll("[data-slot]")].map(rect);
  const items = [...document.querySelectorAll("li:has([data-name])")];
  const samples: Sample[] = [];
  for (let t = 0; t < end + stepMs; t += stepMs) {
    const at = Math.min(t, end);
    for (const animation of animations) animation.currentTime = at;
    const visibleCoins = coins.flatMap((coin, index) => (shown(coin) ? [{ coin, index }] : []));
    samples.push({
      t: at,
      coins: visibleCoins.map(({ index }) => index),
      coin: visibleCoins.length === 1 ? rect(visibleCoins[0].coin) : null,
      lines: items.map((item) =>
        [...item.querySelectorAll("p")].filter(shown).map((p) => Number(getComputedStyle(p).opacity)),
      ),
    });
    if (at === end) break;
  }
  return { end, slots, samples };
}

/** Checks one picked job's roll, from the frozen motion: where the coin is, when each line shows, and where it ends. */
async function expectCoinRolls(page: Page, testInfo: TestInfo, index: number) {
  // Desktop lays the layers out in a row, so the coin travels along x; the phone travels along y.
  const axis = testInfo.project.name === "phone" ? "y" : "x";
  const trace = await page.evaluate(stepMotion, STEP_MS);
  const [start] = trace.samples;
  expect(start.coins, "only the picked job's coin shows at the start").toEqual([index]);
  expect(start.lines, "only the picked job's lines show, all at opacity 0").toEqual(
    LAYERS.map((_, layer) => (layer <= index ? [0] : [])),
  );
  expect(start.coin, "the coin is not in its slot at the start").not.toBeNull();
  expect(inside(start.coin!, trace.slots[index]), "the coin is not in its slot at the start").toBe(false);

  const firstShown: (number | null)[] = Array(index + 1).fill(null);
  for (const sample of trace.samples) {
    expect(sample.coin, `one coin shows at ${sample.t} ms`).not.toBeNull();
    for (let layer = 0; layer <= index; layer++) {
      if (firstShown[layer] !== null || !(sample.lines[layer][0] > 0)) continue;
      firstShown[layer] = sample.t;
      // A line shows only once the coin is within half a slot of that slot's centre, 1 px allowed for rounding.
      const gap = Math.abs(centre(sample.coin!, axis) - centre(trace.slots[layer], axis));
      expect(
        gap,
        `line ${layer + 1} shows at ${sample.t} ms, before the coin is within half a slot of its slot`,
      ).toBeLessThanOrEqual(extent(trace.slots[layer], axis) / 2 + 1);
    }
  }
  expect(firstShown, "every line of the job shows").not.toContain(null);
  for (let layer = 1; layer <= index; layer++) {
    expect(firstShown[layer], `line ${layer + 1} shows after line ${layer}`).toBeGreaterThanOrEqual(
      firstShown[layer - 1]!,
    );
  }
  const end = trace.samples.at(-1)!;
  expect(end.coins, "the coin is in the picked job's slot at the end").toEqual([index]);
  expect(inside(end.coin!, trace.slots[index]), "the coin is inside its slot at the end").toBe(true);
}

test.describe("without JavaScript, at rest", () => {
  test.use({ javaScriptEnabled: false, reducedMotion: "reduce" });

  test("each job shows its lines, names its layer in gold and drops its coin where it fits", async ({ page }) => {
    await page.goto("/");
    await expect(group(page)).toBeVisible();
    await expect(radio(page, JOBS[3].job)).toBeChecked();
    await expect(page.locator("[data-slot]")).toHaveCount(5);
    await expect(page.locator("[data-coin]")).toHaveCount(JOBS.length);

    for (const [index, { job, lines }] of JOBS.entries()) {
      const fits = index + 1;
      await radio(page, job).check({ force: true });
      await expect(radio(page, job)).toBeChecked();

      for (let layer = 0; layer < LAYERS.length; layer++) {
        const item = layers(page).nth(layer);
        if (layer < fits) await expect(item.locator("p:visible")).toHaveText(lines[layer]);
        else await expect(item.locator("p:visible")).toHaveCount(0);
        if (layer === fits - 1) await expect(item.locator("[data-name]")).toHaveCSS("color", GOLD);
        else await expect(item.locator("[data-name]")).not.toHaveCSS("color", GOLD);
      }

      await expect(page.locator("[data-coin]:visible")).toHaveCount(1);
      const coin = await page.locator("[data-coin]").nth(index).boundingBox();
      expect(coin, `the coin of "${job}" is visible`).not.toBeNull();
      await expect(page.locator("[data-coin]").nth(index)).toBeVisible();

      if (fits < LAYERS.length) {
        const box = await slot(page, index).boundingBox();
        expect(inside(coin!, box!), `the coin of "${job}" lies in the slot of ${LAYERS[index]}`).toBe(true);
      } else {
        // No slot takes the last job: its coin is wider than every slot's smaller side, and overlaps none of them.
        for (let i = 0; i < 5; i++) {
          const box = (await slot(page, i).boundingBox())!;
          expect(overlaps(coin!, box), `the coin of "${job}" overlaps the slot ${i + 1}`).toBe(false);
          expect(coin!.width).toBeGreaterThan(Math.min(box.width, box.height));
        }
      }
    }
  });
});

test.describe("with motion and JavaScript", () => {
  test.use({ reducedMotion: "no-preference" });

  test("the first job's coin rolls past the short layers and drops into the slot that fits", async ({
    page,
  }, testInfo) => {
    await page.goto("/");
    await expect(group(page)).toBeVisible();
    await expect(radio(page, JOBS[3].job)).toBeChecked();
    await expectCoinRolls(page, testInfo, 3);
  });

  test("a job picked while the first coin still rolls takes over, and its coin rolls into its own slot", async ({
    page,
  }, testInfo) => {
    await page.goto("/");
    await expect(group(page)).toBeVisible();
    await radio(page, JOBS[4].job).check({ force: true });
    await expect(radio(page, JOBS[4].job)).toBeChecked();
    await expectCoinRolls(page, testInfo, 4);
  });

  test("with reduced motion, a picked job starts no animation and its coin is in its slot", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");
    await expect(group(page)).toBeVisible();
    await radio(page, JOBS[4].job).check({ force: true });
    await expect(radio(page, JOBS[4].job)).toBeChecked();
    expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
    await expect(page.locator("[data-coin]:visible")).toHaveCount(1);
    const coin = await page.locator("[data-coin]").nth(4).boundingBox();
    const box = await slot(page, 4).boundingBox();
    expect(inside(coin!, box!), "the coin is inside its slot").toBe(true);
  });
});

test("the arrow keys move from job to job, and each choice is read out in the status", async ({ page }) => {
  await page.goto("/");
  await expect(group(page)).toBeVisible();
  await expect(radio(page, JOBS[3].job)).toBeChecked();
  await radio(page, JOBS[3].job).focus();
  const status = page.getByRole("region", { name: "Never think about that job again" }).getByRole("status");

  await page.keyboard.press("ArrowDown");
  await expect(radio(page, JOBS[4].job)).toBeChecked();
  await expect(radio(page, JOBS[4].job)).toBeFocused();
  await expect(status).toHaveText(statusOf(4));

  await page.keyboard.press("ArrowDown");
  await expect(radio(page, JOBS[5].job)).toBeChecked();
  await expect(radio(page, JOBS[5].job)).toBeFocused();
  await expect(status).toHaveText(statusOf(5));
});
