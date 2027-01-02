// The two sections between the first screen and the form, and the page with the price. The copy is that of issue 66. Nick
// then moved the rate from the home page to a page of its own.
import { expect, test } from "@playwright/test";
import { email, rate, replyTime, towns } from "../../src/data/site";

const OWN_SYSTEMS = [
  ["Get your message to me", "The form below reaches my phone.", "Software"],
  ["Restart a frozen server", "Most restart themselves. If one stays down, its work moves to another.", "Software"],
  [
    "Undo a bad update",
    "Where an app allows it, a new version is tried first. If it fails, the old one stays.",
    "Software",
  ],
  ["Write and test software", "AI does the work. Fixed rules decide what ships.", "AI"],
  ["Spot a cat at the food dish", "AI recognizes the cat, saves a clip, and can comment aloud.", "AI"],
];

const OWN_JOBS = "These are my own jobs. I never think about them";

const SECTIONS: [heading: string, copy: string[]][] = [
  [
    OWN_JOBS,
    [
      "I love solving problems more than anything else. Getting jobs to look after themselves is a skill I've honed all my life.",
      ...OWN_SYSTEMS.flatMap(([job, answer]) => [job, answer]),
    ],
  ],
  [
    "You know what it costs before I start",
    [
      "A free visit",
      "I come to you, or we talk by phone. Bring up to three jobs.",
      "A written answer",
      "One page: the simplest thing that will last, and what to leave alone. It's free, and yours to keep.",
      "A price with a cap",
      "You agree to it in writing. No travel charge. You buy equipment and software at cost.",
      "My rate",
      "A job you can forget",
      "It runs in your accounts and tells you if it ever stops. If I got it wrong, I fix it free.",
    ],
  ],
  ["Book a free visit", [`You can also email ${email}.`, `I'll get back to you ${replyTime}.`]],
];

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("the offer reads in full, in order, after the first screen", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 2 })).toHaveText(SECTIONS.map(([heading]) => heading));
    for (const [heading, copy] of SECTIONS) {
      const section = page.getByRole("region", { name: heading, exact: true });
      let last = 0;
      for (const text of copy) {
        const line = section.getByText(text, { exact: true });
        await expect(line).toBeVisible();
        const { y } = (await line.boundingBox())!;
        expect(y, `"${text}" comes after what precedes it`).toBeGreaterThanOrEqual(last);
        last = y;
      }
    }
  });
});

test("outside the sorter, the home page shows at most 300 words, the form included", async ({ page }) => {
  await page.goto("/");
  const words = await page.locator("main").evaluate((main: HTMLElement) => {
    for (const sorter of main.querySelectorAll(".jobs, .machine, .answer, .trap")) sorter.remove();
    return main.innerText.split(/\s+/).filter((word) => /[\p{L}\d]/u.test(word)).length;
  });
  expect(words).toBeGreaterThan(200);
  expect(words).toBeLessThanOrEqual(300);
});

test("the home page names no price, and leads to the page that has it", async ({ page }) => {
  await page.goto("/");
  expect(await page.locator("body").innerText()).not.toContain("$");
  const steps = page.getByRole("region", { name: "You know what it costs before I start" });
  await expect(steps.getByRole("link", { name: "My rate" })).toHaveAttribute("href", "/pricing/");
  await page.getByRole("link", { name: "What it costs" }).click();
  await expect(page).toHaveURL("/pricing/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("What it costs");
});

test("the price page has the rate alone, with no typical total and no range, and leads to the form", async ({
  page,
}) => {
  await page.goto("/pricing/");
  await expect(page.getByRole("main").getByRole("paragraph")).toHaveText([
    "The first visit and the written answer are free.",
    `After that it's ${rate}, up to a cap you agree to in writing.`,
    `There's no travel charge in ${towns[0]}, ${towns[1]} and ${towns[2]}. You buy any equipment and software yourself, at cost.`,
    "If something I set up breaks because I got it wrong, I fix it free.",
  ]);
  await page.getByRole("link", { name: "Book a free visit" }).click();
  await expect(page).toHaveURL("/#contact");
  await expect(page.getByRole("heading", { name: "Book a free visit" })).toBeInViewport({ ratio: 1 });
});

// 320 pixels is also a window of 1280 at a zoom of 400%.
for (const width of [320, 700, 1280]) {
  test(`at ${width} pixels each own system ties its layer to its job`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/");
    const table = page.getByRole("table", { name: OWN_JOBS });
    await expect(table.getByRole("columnheader")).toHaveText(["Job", "What does it", "Layer"]);
    await expect(table.getByRole("rowheader")).toHaveText(OWN_SYSTEMS.map(([job]) => job));
    for (const [job, ...answers] of OWN_SYSTEMS) {
      const row = table.getByRole("row").filter({ has: page.getByRole("rowheader", { name: job, exact: true }) });
      const cells = await row.getByRole("cell").all();
      expect(cells).toHaveLength(answers.length);
      for (const [i, cell] of cells.entries()) {
        await expect(cell).toHaveText(answers[i]);
        await expect(cell).toBeVisible();
      }
      for (const cell of [row.getByRole("rowheader"), ...cells]) {
        const { x, width: cellWidth } = (await cell.boundingBox())!;
        expect(x).toBeGreaterThanOrEqual(0);
        expect(x + cellWidth).toBeLessThanOrEqual(width);
        // Not cut: all of the text is inside its cell.
        expect(await cell.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0);
      }
    }
  });
}

test("a browser gives a screen reader the table as a table, also where its rows are stacked", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto("/");
  // The browser's own accessibility tree: a changed `display` can take a table's meaning away, which the locators above
  // don't see.
  // Context7: /microsoft/playwright, "newCDPSession"
  const session = await page.context().newCDPSession(page);
  const { nodes } = await session.send("Accessibility.getFullAXTree");
  const count = (role: string) => nodes.filter((node) => !node.ignored && node.role?.value === role).length;
  expect({
    rows: count("row"),
    jobs: count("rowheader"),
    headings: count("columnheader"),
    cells: count("cell"),
  }).toEqual({
    rows: OWN_SYSTEMS.length + 1,
    jobs: OWN_SYSTEMS.length,
    headings: 3,
    cells: OWN_SYSTEMS.length * 2,
  });
});

test("with the keyboard alone, the action leads past the offer to the form", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" }); // the jump is at once, so where it ends can be measured
  await page.goto("/");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Book a free visit" })).toBeFocused();
  await page.keyboard.press("Enter");
  const heading = page.getByRole("heading", { name: "Book a free visit" });
  await expect(heading).toBeInViewport({ ratio: 1 });
  expect((await heading.boundingBox())!.y, "the space above the heading").toBeGreaterThan(24);
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: email })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByLabel("Your name")).toBeFocused();
});
