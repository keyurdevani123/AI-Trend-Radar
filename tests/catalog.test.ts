import assert from "node:assert/strict";
import test from "node:test";
import { categories, tools } from "../lib/catalog.ts";
import { searchTools, summarize } from "../lib/search.ts";

const summaries = tools.map(summarize);
const names = (query: string) => searchTools(summaries, query).map((tool) => tool.name);

test("starter listings have unique slugs and known categories", () => {
  assert.equal(new Set(tools.map((tool) => tool.slug)).size, tools.length);
  assert.ok(tools.every((tool) => categories.includes(tool.category)));
});

test("search by name puts the exact tool first", () => {
  assert.equal(names("cursor")[0], "Cursor");
  assert.equal(names("  CHATGPT ")[0], "ChatGPT");
  assert.equal(names("mid")[0], "Midjourney");
});

test("search understands a task written in plain words", () => {
  assert.equal(names("automate repetitive work between apps")[0], "Zapier AI");
  assert.ok(names("make a picture for my project").slice(0, 2).includes("Midjourney"));
  assert.equal(names("turn my script into speech")[0], "ElevenLabs");
  assert.ok(names("write emails").length > 0);
});

test("search returns nothing for unrelated words and everything for an empty query", () => {
  assert.deepEqual(names("quantum plumbing invoices"), []);
  assert.equal(names("").length, tools.length);
  assert.equal(names("the best ai tools").length, tools.length);
});

test("summaries leave out long text the browser does not need", () => {
  const summary = summarize(tools[0]);
  assert.ok(!("description" in summary) && !("limitations" in summary));
});
