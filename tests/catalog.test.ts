import assert from "node:assert/strict";
import test from "node:test";
import { filterTools, getToolBySlug, tools } from "../lib/catalog.ts";

test("catalog contains unique, addressable tool slugs", () => {
  const slugs = tools.map((tool) => tool.slug);
  assert.equal(new Set(slugs).size, slugs.length);
  for (const slug of slugs) assert.ok(getToolBySlug(slug));
});

test("search matches names, use cases, and audience without case sensitivity", () => {
  assert.equal(filterTools({ query: "VOICE" }).some((tool) => tool.slug === "elevenlabs"), true);
  assert.equal(filterTools({ query: "small teams" }).some((tool) => tool.slug === "canva"), true);
  assert.deepEqual(filterTools({ query: "no-such-tool" }), []);
});

test("category and query filters can be combined", () => {
  const results = filterTools({ query: "draft", category: "Writing & Research" });
  assert.ok(results.length > 0);
  assert.ok(results.every((tool) => tool.category === "Writing & Research"));
});

test("empty or whitespace filters return the full catalog", () => {
  assert.equal(filterTools({ query: "  ", category: " " }).length, tools.length);
});
