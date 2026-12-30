// Which site a visit is counted under.
import { expect, it } from "vitest";
import { referrerHost } from "../../src/scripts/rum";

it.each([
  ["another site", "https://www.facebook.com/groups/1", "www.facebook.com"],
  ["this site itself", "https://automate.nickdavenock.pro/sent/", ""],
  ["nowhere the browser tells of", "", ""],
])("a visitor from %s", (_, referrer, host) => {
  expect(referrerHost(referrer, "automate.nickdavenock.pro")).toBe(host);
});
