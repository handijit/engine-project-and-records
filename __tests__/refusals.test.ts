import { expect, it } from "vitest";

const SOURCES = import.meta.glob<string>("../lib/react/**/*.{ts,tsx}", {
  query: "?raw",
  import: "default",
  eager: true,
});

it("throws a page's own sentence as a refusal: `sayError` hides a plain error's", () => {
  const files = Object.entries(SOURCES);
  expect(files.length).toBeGreaterThan(20);
  expect(
    files.flatMap(([path, text]) => (/\bnew Error\(/u.test(text) ? [path] : []))
  ).toEqual([]);
});
