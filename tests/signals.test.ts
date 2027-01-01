import assert from "node:assert/strict";
import test from "node:test";
import { tools, type Signals, type Tool } from "../lib/catalog.ts";
import { launchRate, newestTools, popularTools, rankedList, relatedTools, risingTools } from "../lib/signals.ts";

const now = new Date("2026-12-31T00:00:00Z");
const tool = (slug: string, signals: Partial<Signals> | null, overrides: Partial<Tool> = {}): Tool => ({
  ...tools[0], slug, name: slug, ...overrides,
  signals: signals && {
    stars: 1000, starsGained: null, gainedOverDays: null, measuredAt: "2026-12-30T18:00:00Z",
    repoUpdatedAt: null, repositoryUrl: "https://github.com/a/b", ...signals,
  },
});
const slugs = (list: Tool[]) => list.map((item) => item.slug);

test("popular ranks by stars and leaves out tools without a repository", () => {
  assert.deepEqual(slugs(popularTools([tool("small", { stars: 5 }), tool("none", null), tool("big", { stars: 900 })])), ["big", "small"]);
});

test("rising favours relative growth but not tiny projects", () => {
  const list = risingTools([
    tool("giant", { stars: 200_000, starsGained: 2000 }),
    tool("fast", { stars: 6000, starsGained: 1500 }),
    tool("tiny", { stars: 24, starsGained: 20 }),
  ], now);
  assert.deepEqual(slugs(list), ["fast", "tiny", "giant"]);
});

test("rising hides unknown, negligible, negative, and outdated growth", () => {
  assert.deepEqual(risingTools([
    tool("unknown", {}), tool("flat", { starsGained: 3 }), tool("down", { starsGained: -50 }),
    tool("stale", { starsGained: 500, measuredAt: "2026-12-20T00:00:00Z" }),
  ], now), []);
});

test("newest and related lists are ordered and exclude the tool itself", () => {
  const list = [tool("old", null, { addedAt: "2026-12-01" }), tool("new", null, { addedAt: "2026-12-30" })];
  assert.deepEqual(slugs(newestTools(list)), ["new", "old"]);
  assert.deepEqual(slugs(relatedTools(list[0], [...list, tool("other", null, { category: "Video" })])), ["new"]);
});

const repo = (createdAt: string | null, topics: string[] = []) => ({ language: null, license: null, topics, createdAt });

test("rising shows stars per day since launch until a week of history exists", () => {
  const fresh = tool("fresh", { stars: 3000 }, { repo: repo("2026-12-20T18:00:00Z") });
  const slow = tool("slow", { stars: 5000 }, { repo: repo("2026-06-01T00:00:00Z") });
  const old = tool("old", { stars: 90_000 }, { repo: repo("2020-01-01T00:00:00Z") });
  assert.equal(launchRate(fresh), 300);
  const waiting = rankedList("rising", [slow, old, fresh, tool("none", null)], now);
  assert.deepEqual([waiting.measure, slugs(waiting.tools)], ["launch", ["fresh", "slow"]]);
  const measured = rankedList("rising", [fresh, tool("grown", { starsGained: 40 })], now);
  assert.deepEqual([measured.measure, slugs(measured.tools)], ["growth", ["grown"]]);
});

test("similar tools are matched by distinctive words, across categories", () => {
  const voice = tool("voice", {}, { category: "AI Agents", oneLiner: "Control your computer by voice", useCases: ["Open apps by voice"], repo: repo(null, ["voice-control"]) });
  const phone = tool("phone", {}, { category: "Automation", oneLiner: "Phone assistant that listens to voice", useCases: ["Open apps"], repo: repo(null, ["voice-control"]) });
  const shapes = tool("shapes", { stars: 9000 }, { category: "AI Agents", oneLiner: "Make models from text", useCases: ["Export models"] });
  const music = tool("music", {}, { category: "Audio & Voice", oneLiner: "Compose songs", useCases: ["Write lyrics"] });
  assert.deepEqual(slugs(relatedTools(voice, [voice, shapes, phone, music])), ["phone", "shapes"]);
});
