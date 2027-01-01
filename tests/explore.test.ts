import assert from "node:assert/strict";
import test from "node:test";
import { tools, type Tool } from "../lib/catalog.ts";
import { compareHref, parseCompare } from "../lib/compare.ts";
import { formatAge } from "../lib/format.ts";
import { filterTools, NO_FILTERS, summarize, type ExploreFilters } from "../lib/search.ts";

const now = Date.parse("2027-01-02T12:00:00Z");
const make = (slug: string, updated: string | null, license: string | null, overrides: Partial<Tool> = {}) => summarize({
  ...tools[0], slug, name: slug,
  signals: updated ? { stars: slug.length, starsGained: null, gainedOverDays: null, measuredAt: updated, repoUpdatedAt: updated, repositoryUrl: "https://github.com/a/b" } : null,
  repo: updated ? { language: "Dart", license, topics: ["android-app"], createdAt: null } : null,
  ...overrides,
});
const list = [
  make("open", "2027-01-01T00:00:00Z", "MIT"),
  make("dormant", "2026-10-01T00:00:00Z", "MIT"),
  make("source", "2026-12-30T00:00:00Z", null),
  make("hosted", null, null),
];
const find = (filters: Partial<ExploreFilters>, saved: string[] = []) =>
  filterTools(list, { ...NO_FILTERS, ...filters }, { saved, now }).map((tool) => tool.slug);

test("quick filters combine, and saved keeps only chosen tools", () => {
  assert.deepEqual(find({ open: "1" }), ["open", "dormant"]);
  assert.deepEqual(find({ active: "1" }), ["open", "source"]);
  assert.deepEqual(find({ open: "1", active: "1" }), ["open"]);
  assert.deepEqual(find({ saved: "1" }, ["hosted", "removed-tool"]), ["hosted"]);
  assert.deepEqual(find({ saved: "1" }), []);
});

test("sorting by update puts tools without a repository last", () => {
  assert.deepEqual(find({ sort: "updated" }), ["open", "source", "dormant", "hosted"]);
});

test("repository topics and language are searchable", () => {
  assert.deepEqual(find({ q: "android" }).sort(), ["dormant", "open", "source"]);
  assert.equal(find({ q: "dart" }).length, 3);
});

test("comparison links accept at most three valid, distinct tools", () => {
  assert.deepEqual(parseCompare("a,b,a,c,d"), ["a", "b", "c"]);
  assert.deepEqual(parseCompare(["a", "b"]), ["a", "b"]);
  assert.deepEqual(parseCompare("<script>,../x,ok-1"), ["ok-1"]);
  assert.deepEqual(parseCompare(undefined), []);
  assert.equal(compareHref(["a", "b"]), "/compare?tools=a,b");
});

test("ages are short and never negative", () => {
  assert.equal(formatAge("2027-01-02T01:00:00Z", now), "today");
  assert.equal(formatAge("2027-01-03T01:00:00Z", now), "today");
  assert.equal(formatAge("2027-01-01T11:00:00Z", now), "1 day ago");
  assert.equal(formatAge("2026-10-02T00:00:00Z", now), "3 months ago");
  assert.equal(formatAge("2023-01-02T00:00:00Z", now), "4 years ago");
});
