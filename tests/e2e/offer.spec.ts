// The sections between the first screen and the form. The copy is that of issue 5, of issue 16 for Nick's own systems, and
// of issue 17 for what doing nothing costs and who looks after the work.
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

const OWN_SYSTEMS = [
  ["Get your message to me", "The form on this page reaches my phone", "No"],
  ["Restart a frozen server", "Most of mine restart themselves. If one stays down, its work moves to another", "No"],
  ["Undo a bad update", "Where an app allows it, a new version is tried first. If it fails, the old one stays", "No"],
  ["Write and test software", "AI agents do the work. Fixed rules decide what ships", "Yes"],
  [
    "Spot a cat at the food dish",
    "A camera recognises the cat, saves a clip, and the house can comment on it aloud",
    "Yes",
  ],
];

const TABLES = [
  {
    rowLabel: "example",
    caption: "These are examples, not work I've done for clients.",
    columns: ["Job", "My answer", "Why"],
    rows: EXAMPLES,
  },
  {
    rowLabel: "own system",
    caption: "These are my own systems, not work I've done for clients.",
    columns: ["Job", "What I set up", "AI?"],
    rows: OWN_SYSTEMS,
  },
];

const RESPONSIBILITY =
  "I stand by my work. If something I set up breaks because I got it wrong, I fix it free. I'm not responsible for work " +
  "somebody else does, even if I recommended it.";

const SECTIONS: [heading: string, copy: string[]][] = [
  [
    "Do you still do this by hand?",
    [
      "Typing the same order into two places",
      "Reminding customers about appointments",
      "Chasing unpaid invoices",
      "Following up on quotes",
      "Answering the same question all day",
      "A job that takes 15 minutes every working day takes 65 hours a year.",
      "15 minutes × 5 days a week × 52 weeks = 65 hours",
    ],
  ],
  [
    "Some jobs are worth automating. Some aren't.",
    ["These are examples, not work I've done for clients.", ...EXAMPLES.flat()],
  ],
  [
    "Jobs I never think about any more",
    [
      "These are my own systems, not work I've done for clients.",
      ...OWN_SYSTEMS.flatMap(([job, setUp]) => [job, setUp]),
    ],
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
      RESPONSIBILITY,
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

test("only the hourly rate has a price: no typical total and no range", async ({ page }) => {
  await page.goto("/");
  const lines = (await page.locator("body").innerText()).split("\n").filter((line) => line.includes("$"));
  expect(lines).toEqual([
    `Then ${rate}, with a cap you agree first.`,
    `After that it's ${rate}, up to the cap we agreed, with no travel charge in ${courtenay}, ${comox} and ${cumberland}.`,
  ]);
});

// 320 pixels is also a window of 1280 at a zoom of 400%.
for (const width of [320, 700, 1280]) {
  for (const { rowLabel, caption, columns, rows } of TABLES) {
    test(`at ${width} pixels each ${rowLabel} ties its answers to its job`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await page.goto("/");
      const table = page.getByRole("table", { name: caption });
      await expect(table.getByRole("columnheader")).toHaveText(columns);
      await expect(table.getByRole("rowheader")).toHaveText(rows.map(([job]) => job));
      for (const [job, ...answers] of rows) {
        const row = table.getByRole("row").filter({ has: page.getByRole("rowheader", { name: job, exact: true }) });
        const cells = await row.getByRole("cell").all();
        expect(cells).toHaveLength(answers.length);
        for (const [i, cell] of cells.entries()) await expect(cell).toHaveAccessibleName(answers[i]);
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
}

test("where the rows are stacked, each own system shows what its yes or no answers", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto("/");
  const table = page.getByRole("table", { name: "These are my own systems" });
  const answers = table.getByRole("cell").filter({ has: page.getByText("AI?", { exact: true }) });
  await expect(answers).toHaveText(OWN_SYSTEMS.map(([, , ai]) => `AI? ${ai}`));
  for (const label of await answers.getByText("AI?", { exact: true }).all()) await expect(label).toBeVisible();
});

test("a browser gives a screen reader the tables as tables, also where their rows are stacked", async ({ page }) => {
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
    rows: EXAMPLES.length + OWN_SYSTEMS.length + 2,
    jobs: EXAMPLES.length + OWN_SYSTEMS.length,
    headings: 6,
    cells: (EXAMPLES.length + OWN_SYSTEMS.length) * 2,
  });
});

test("with the keyboard alone, the action leads past the offer to the form", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" }); // the jump is at once, so where it ends can be measured
  await page.goto("/");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Book a free visit" }).first()).toBeFocused();
  await page.keyboard.press("Enter");
  const heading = page.getByRole("heading", { name: "Book a free visit" });
  await expect(heading).toBeInViewport({ ratio: 1 });
  expect((await heading.boundingBox())!.y, "the space above the heading").toBeGreaterThan(24);
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: email })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByLabel("Your name")).toBeFocused();
});

for (const [heading, precedingText] of [
  ["Jobs I never think about any more", "Spot a cat at the food dish"],
  ["What it costs", RESPONSIBILITY],
]) {
  test(`an owner can book right after "${heading}"`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");
    const section = page.getByRole("region", { name: heading, exact: true });
    const book = section.getByRole("link", { name: "Book a free visit" });
    const above = section.getByText(precedingText, { exact: true });
    expect((await book.boundingBox())!.y, "below what the section says").toBeGreaterThan(
      (await above.boundingBox())!.y,
    );
    await book.click();
    await expect(page.getByRole("heading", { name: "Book a free visit" })).toBeInViewport({ ratio: 1 });
    await expect(page.getByLabel("Your name")).toBeInViewport();
  });
}

test("Nick's few clients at a time are named beside a way to book", async ({ page }) => {
  await page.goto("/");
  const section = page.getByRole("region", { name: "Jobs I never think about any more" });
  const book = (await section.getByRole("link", { name: "Book a free visit" }).boundingBox())!;
  const few = (await section.getByText("I take a few clients at a time.", { exact: true }).boundingBox())!;
  const gap = few.y - (book.y + book.height);
  expect(gap, "pixels from the button down to the sentence").toBeLessThan(40);
  expect(few.y + few.height, "the sentence isn't above the button").toBeGreaterThan(book.y);
});
