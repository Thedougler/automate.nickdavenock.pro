// The preview that a shared link shows, public/og.png: the first screen of the page, without its button and link. So its
// words come from the site facts module and its look from the page, and a change to either fails here until
// `mise run baselines` draws it again. playwright.config.ts has its size.
import { expect, test } from "@playwright/test";
import { openForPicture } from "./checks";

test("the preview image shows the first screen as it is", async ({ page }) => {
  await openForPicture(page);
  await page.addStyleTag({
    content: `
      .hero.hero { position: fixed; inset: 0; z-index: 1; display: grid; align-items: center; padding: 0; background: var(--ground) }
      .hero .wrap { width: calc(100% - 7rem) } /* apps cut a little off the sides */
      .hero .action { display: none }
      .hero .machine { margin-top: 2.5rem } /* the room of the button and link */`,
  });
  expect(await page.screenshot()).toMatchSnapshot("og.png");
});
