// The browser's rules for a message. server/contact_test.go holds the server to the same cases.
import { describe, expect, it } from "vitest";
import cases from "../contact-cases.json";
import { type Field, validate } from "../../src/scripts/contact";

// `repeat` writes a value that many times and `suffix` ends it, so that the file stays readable.
type Case = { repeat?: Partial<Record<Field, number>>; suffix?: Partial<Record<Field, string>> };

describe("a message", () => {
  it.each(cases)("with $title", ({ input, problems, ...long }) => {
    const { repeat, suffix } = long as Case;
    const message = Object.fromEntries(
      Object.entries(input).map(([field, value]) => [
        field,
        value.repeat(repeat?.[field as Field] ?? 1) + (suffix?.[field as Field] ?? ""),
      ]),
    ) as Record<Field, string>;
    expect(validate(message)).toEqual(problems);
  });
});
