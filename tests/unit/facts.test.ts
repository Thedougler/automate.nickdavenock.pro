// Each site fact is defined once, in src/data/site.ts, so that a change is one edit.
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { email, rate, replyTime, towns } from "../../src/data/site";

const files = ["src", "public", "server", "tests"]
  .flatMap((dir) => readdirSync(dir, { recursive: true, withFileTypes: true }))
  .filter((file) => file.isFile())
  .map((file) => `${file.parentPath}/${file.name}`)
  .filter((path) => /\.(astro|ts|mjs|go|svg|txt)$/.test(path) && !path.startsWith("server/dist/"));

describe("the site facts", () => {
  // The rate by its amount, however it is worded. "Comox Valley" is the region, not the town.
  it.each([rate.split(" ")[0], email, replyTime, ...towns])("%s is written in the site facts module alone", (fact) => {
    const repeats = files.filter((path) => readFileSync(path, "utf8").replaceAll("Comox Valley", "").includes(fact));
    expect(repeats).toEqual(["src/data/site.ts"]);
  });
});
