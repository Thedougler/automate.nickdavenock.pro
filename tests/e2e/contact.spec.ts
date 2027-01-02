import { randomBytes } from "node:crypto";
import { test, expect, type Page } from "@playwright/test";
import { email, replyTime } from "../../src/data/site";
import { contrast, expectAccessible, expectNoSidewaysScrolling } from "./checks";

const REPLY = `I'll get back to you ${replyTime}.`;
const SENT = `Thanks, your message is on its way. ${REPLY}`;
const FAILED = "Your message didn't send. Please try again in a few minutes.";
const FAILING_JOB = "Invoices, and simulate relay failure";

const name = (page: Page) => page.getByLabel("Your name");
const phone = (page: Page) => page.getByLabel("Phone number", { exact: true });
const mail = (page: Page) => page.getByLabel("Email address", { exact: true });
const job = (page: Page) => page.getByLabel("Which job eats up your time?");
const send = (page: Page) => page.getByRole("button", { name: "Send message" });
const status = (page: Page) => page.locator("form").getByRole("status");
/** Every promise of an answer that a visitor can see, wherever it is on the page. */
const promises = (page: Page) => page.getByText(replyTime).filter({ visible: true });

/** Opens the page as a visitor of its own, since the server limits each one, who opened it a minute ago, since it takes a
 * form sent at once for a bot's. */
async function open(page: Page) {
  const [a, b, c] = randomBytes(3);
  await page.setExtraHTTPHeaders({ "Cf-Connecting-Ip": `10.${a}.${b}.${c}` });
  await page.clock.setFixedTime(Date.now() - 60_000);
  await page.goto("/");
}

async function fill(page: Page, theJob = "Invoices") {
  await name(page).fill("Ada");
  await phone(page).fill("(250) 555-0123");
  await job(page).fill(theJob);
}

/** Posts the form as a browser without JavaScript does, in a page that a test can still inspect. */
const post = (page: Page) =>
  Promise.all([
    page.waitForURL("**/api/contact"),
    page.evaluate(() => document.querySelector<HTMLFormElement>("[data-contact]")!.submit()),
  ]);

test("the visitor reads beside the form when Nick answers", async ({ page }) => {
  await open(page);
  const contact = page.getByRole("region", { name: "Book a free visit" });
  await expect(contact.getByText(REPLY, { exact: true })).toBeVisible();
  await expect(promises(page)).toHaveCount(1);
});

test("a visitor sends a message with the keyboard alone, and leaves only a phone number", async ({ page }) => {
  await open(page);
  await name(page).focus();
  await page.keyboard.type("Ada");
  await page.keyboard.press("Tab");
  await page.keyboard.type("(250) 555-0123");
  await page.keyboard.press("Tab");
  await expect(mail(page)).toBeFocused();
  await page.keyboard.press("Tab");
  await page.keyboard.type("Invoices");
  await page.keyboard.press("Tab");
  await expect(send(page)).toBeFocused(); // and not the field that only bots fill in
  await page.keyboard.press("Enter");
  await expect(status(page)).toHaveText(SENT);
  await expect(name(page)).toHaveValue("");
  await expect(send(page)).toBeFocused();
});

test("a problem is named beside its field until it is put right", async ({ page }) => {
  await open(page);
  await send(page).click();
  await expect(name(page)).toBeFocused();
  await expect(name(page)).toHaveAccessibleDescription("Enter your name.");
  await expect(phone(page)).toHaveAccessibleDescription("Enter a phone number or an email address.");
  await expect(job(page)).toHaveAccessibleDescription("Tell me which job eats up your time.");
  await expect(page.locator("[aria-invalid=true]")).toHaveCount(3);
  // Enter in a field that is wrong moves no focus, so the answer has to say it.
  await name(page).press("Enter");
  await expect(status(page)).toHaveText("Your message isn't sent yet. Check the notes under the fields.");
  await name(page).fill("Ada");
  await mail(page).fill("ada@example.com"); // which is enough without a phone number
  await expect(page.locator("[aria-invalid=true]")).toHaveCount(1);
  await expect(phone(page)).toHaveAccessibleDescription("");
  await job(page).fill("Invoices");
  await expect(status(page)).toHaveText("");
  await send(page).click();
  await expect(status(page)).toHaveText(SENT);
});

test('"Sent" waits for the server\'s answer, and a second press sends nothing', async ({ page }) => {
  let requests = 0;
  let answer = () => {};
  const held = new Promise<void>((resolve) => (answer = resolve));
  await page.route("/api/contact", async (route) => {
    requests++;
    await held;
    await route.continue();
  });
  await open(page);
  await fill(page);
  await send(page).click();
  await expect(status(page)).toHaveText("Sending…");
  await send(page).press("Enter");
  answer();
  await expect(status(page)).toHaveText(SENT);
  expect(requests).toBe(1);
});

for (const [failure, said] of [
  ["the relay fails", FAILED],
  ["the connection drops", "Your message didn't send. Check your connection and try again."],
  ["the gateway refuses it", FAILED],
]) {
  test(`when ${failure}, the visitor keeps what they typed and sees the email address`, async ({ page }) => {
    if (failure === "the connection drops") await page.route("/api/contact", (route) => route.abort());
    if (failure === "the gateway refuses it")
      await page.route("/api/contact", (route) => route.fulfill({ status: 429, body: "Too Many Requests" }));
    await open(page);
    await fill(page, FAILING_JOB);
    await send(page).click();
    await expect(status(page)).toHaveText(said);
    await expect(promises(page)).toHaveCount(0);
    await expect(page.getByText("You can also email me at").getByRole("link", { name: email })).toBeVisible();
    await expect(name(page)).toHaveValue("Ada");
    await expect(phone(page)).toHaveValue("(250) 555-0123");
    await expect(job(page)).toHaveValue(FAILING_JOB);
  });
}

test("after a failure, nothing promises an answer until a second try is sent", async ({ page }) => {
  const { promise: accepted, resolve: accept } = Promise.withResolvers<void>();
  await page.route("/api/contact", (route) => route.abort());
  await open(page);
  await fill(page);
  await send(page).click();
  await expect(promises(page)).toHaveCount(0);
  await page.unroute("/api/contact");
  await page.route("/api/contact", async (route) => {
    await accepted;
    await route.fulfill({ json: { message: "Thanks, your message is on its way." } });
  });
  await send(page).click();
  await expect(status(page)).toHaveText("Sending…");
  await expect(promises(page)).toHaveCount(0);
  accept();
  await expect(status(page)).toHaveText(SENT);
  await expect(promises(page)).toHaveCount(2); // beside the form, and in the confirmation
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("a sent message leads to a page that says so", async ({ page }) => {
    await open(page);
    await fill(page);
    await send(page).click();
    await expect(page).toHaveURL("/sent/");
    await expect(page.getByText(SENT)).toBeVisible();
    await page.getByRole("link", { name: "Go to the home page" }).click();
    await expect(page).toHaveURL("/");
  });

  test("a failed one comes back filled in, and can be sent from there", async ({ page }) => {
    await open(page);
    await fill(page, FAILING_JOB);
    await phone(page).fill("555-0123");
    await send(page).click();
    await expect(page.getByRole("alert")).toHaveText("Enter a phone number of 10 to 15 digits, with its area code.");
    await expect(page.getByRole("alert")).toBeFocused();
    await expect(phone(page)).toHaveAccessibleDescription(
      "Enter a phone number of 10 to 15 digits, with its area code.",
    );
    await phone(page).fill("250-555-0123");
    await send(page).click();
    await expect(page.getByRole("alert")).toHaveText(FAILED);
    await expect(promises(page)).toHaveCount(0);
    await expect(page.getByRole("link", { name: email })).toBeVisible();
    await expect(name(page)).toHaveValue("Ada");
    await expect(job(page)).toHaveValue(FAILING_JOB);
    await job(page).fill("Invoices");
    await send(page).click();
    await expect(page).toHaveURL("/sent/");
  });
});

/** The states of the form that a visitor sees after they press the button. */
const STATES: Record<string, (page: Page) => Promise<unknown>> = {
  "the form with its problems": async (page) => {
    await send(page).click();
    await expect(name(page)).toHaveAccessibleDescription("Enter your name.");
  },
  "the form after a failure": async (page) => {
    await page.route("/api/contact", (route) => route.fulfill({ status: 503 })); // which spares the limit of the server
    await fill(page, FAILING_JOB);
    await send(page).click();
    await expect(status(page)).toHaveText(FAILED);
  },
  "the page of problems": post,
  "the page of a failure": async (page) => {
    await fill(page, FAILING_JOB);
    await post(page);
    await expect(page.getByRole("alert")).toHaveText(FAILED);
  },
};

for (const [state, reach] of Object.entries(STATES)) {
  test(`${state} has no accessibility problem`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await open(page);
    await reach(page);
    await expectAccessible(page);
    await expectNoSidewaysScrolling(page);
  });
}

// axe reads the contrast of text alone.
test("the edge of a field stands out, right or wrong, and a problem isn't the gold of a button", async ({ page }) => {
  await open(page);
  await send(page).click();
  await mail(page).focus();
  const look = await page.evaluate(() => {
    const style = (selector: string) => getComputedStyle(document.querySelector(selector)!);
    return {
      ground: getComputedStyle(document.body).backgroundColor,
      well: style("#c-email").backgroundColor,
      button: style("button").backgroundColor,
      problem: style("#c-name-problem").color,
      marks: {
        right: style("#c-email").borderTopColor,
        wrong: style("#c-name").borderTopColor,
        focus: style("#c-email").outlineColor,
      },
    };
  });
  for (const [mark, color] of Object.entries(look.marks)) {
    for (const ground of [look.ground, look.well]) {
      expect(contrast(color, ground), `${mark}: ${color} on ${ground}`).toBeGreaterThanOrEqual(3);
    }
    expect(color, mark).not.toBe(look.button);
  }
  expect(look.problem).toBe(look.marks.wrong);
});
