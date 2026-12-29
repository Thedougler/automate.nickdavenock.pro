// The sections between the first screen and the form. The copy is the approved copy of issue 5.
import { expect, test } from "@playwright/test";
import { email, rate, towns } from "../../src/data/site";

const [courtenay, comox, cumberland] = towns;

const EXAMPLES = [
  ["Remind customers about appointments", "Turn on what you have", "Many booking tools already do it"],
  ["Copy web orders into the accounts", "Ordinary software, no AI", "The fields are the same every time"],
  ["Switch off the lights and signs at closing", "A timer", "No software to break"],
  ["Answer customer emails", "AI can draft, you still check", "That's help, not automation"],
  ["Price custom work from photos", "Keep doing it yourself", "One bad quote can wipe out the savings"],
];

const SECTIONS: [heading: string, copy: string[]][] = [
  [
    "Do you still do this by hand?",
    [
      "Typing the same order into two places",
      "Reminding customers about appointments",
      "Chasing unpaid invoices",
      "Following up on quotes",
      "Answering the same question all day",
    ],
  ],
  [
    "Some jobs are worth automating. Some aren't.",
    ["These are examples, not work I've done for clients.", ...EXAMPLES.flat()],
  ],
  [
    "How it works",
    [
      "A free visit",
      `I come to you in ${courtenay}, ${comox} or ${cumberland}, or we talk by phone. We go through up to three jobs.`,
      "A written answer",
      "One page: the cheapest thing that will work and last, what to leave alone, and why. It's yours, whoever you hire.",
      "You choose",
      "I give you a written estimate with a cap before any paid work starts.",
      "You own it, and forget it",
      "It runs in your accounts and tells you if it ever stops. You get instructions your staff can follow.",
    ],
  ],
  [
    "Already asked ChatGPT?",
    [
      "It'll usually tell you yes. It won't always tell you when the result would be slow, unreliable or dearer than " +
        "doing it by hand. I will, and I'll tell you what would work instead.",
    ],
  ],
  [
    "What it costs",
    [
      "The first visit and the written answer are free.",
      `After that it's ${rate}, up to the cap we agreed, with no travel charge in ${courtenay}, ${comox} and ${cumberland}.`,
      "Anything you need to buy, you buy yourself, at cost.",
    ],
  ],
  [
    "Who you'd be working with",
    [
      "I love solving problems more than anything else. Getting jobs to look after themselves is a skill I've honed all my life.",
      "I build and run my own automated systems, some of them with AI agents. I take a few clients at a time, part time.",
    ],
  ],
];

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("the offer reads in full, in order, between the first screen and the form", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 2 })).toHaveText([
      ...SECTIONS.map(([heading]) => heading),
      "Book a free visit",
    ]);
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

// 320 pixels is also a window of 1280 at a zoom of 400%.
for (const width of [320, 700, 1280]) {
  test(`at ${width} pixels each example ties Nick's answer to its job`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/");
    const table = page.getByRole("table", { name: "These are examples, not work I've done for clients." });
    await expect(table.getByRole("columnheader")).toHaveText(["Job", "My answer", "Why"]);
    await expect(table.getByRole("rowheader")).toHaveText(EXAMPLES.map(([job]) => job));
    for (const [job, answer, why] of EXAMPLES) {
      const row = table.getByRole("row").filter({ has: page.getByRole("rowheader", { name: job, exact: true }) });
      await expect(row.getByRole("cell")).toHaveText([answer, why]);
      for (const cell of [row.getByRole("rowheader"), ...(await row.getByRole("cell").all())]) {
        const { x, width: cellWidth } = (await cell.boundingBox())!;
        expect(x).toBeGreaterThanOrEqual(0);
        expect(x + cellWidth).toBeLessThanOrEqual(width);
        // Not cut: all of the text is inside its cell.
        expect(await cell.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0);
      }
    }
  });
}

test("a browser gives a screen reader the examples as a table, also where they are stacked", async ({ page }) => {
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
    rows: EXAMPLES.length + 1,
    jobs: EXAMPLES.length,
    headings: 3,
    cells: EXAMPLES.length * 2,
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
