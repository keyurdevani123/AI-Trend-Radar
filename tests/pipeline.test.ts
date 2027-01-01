import assert from "node:assert/strict";
import test from "node:test";
import { createDatabase } from "../pipeline/database.ts";
import { runPipeline } from "../pipeline/run.ts";
import type { Writer } from "../pipeline/ai.ts";
import type { GitHub } from "../pipeline/github.ts";
import { answer, fakeGitHub, fakeWriter, noWriter, NOW, publicDns, quietWeb, repository } from "./helpers/fakes.ts";
import { startSupabase } from "./helpers/supabase.ts";

const DAY = 86_400_000;

async function setup() {
  const supabase = await startSupabase();
  const database = createDatabase("https://project.supabase.co", "service-key", supabase.fetch);
  const run = (github: GitHub, writer: Writer, now = NOW, fetchImpl = quietWeb) =>
    runPipeline({ database, github, writer, now, fetchImpl, resolve: publicDns });
  const rows = async (sql: string) => (await supabase.db.query<Record<string, any>>(sql)).rows;
  return { ...supabase, database, run, rows };
}
const good = () => fakeWriter(() => ({ status: "ok", answer: answer(), model: "test-model" }));

test("publishes a grounded candidate end to end with evidence, licence pricing, and history", async () => {
  const { run, rows } = await setup();
  const github = fakeGitHub([repository("acme/docchat", { homepage_url: "https://docchat.example/?utm_source=github" })]);
  const result = await run(github, good());
  assert.deepEqual(result.errors, []);
  assert.equal(result.status, "succeeded");
  assert.equal(result.stats.published, 1);

  const [tool] = await rows("select t.*, c.slug as category from tools t join categories c on c.id = t.category_id");
  assert.equal(tool.status, "published");
  assert.equal(tool.category, "knowledge-search");
  assert.equal(tool.content_origin, "ai");
  assert.equal(tool.canonical_url, "https://docchat.example/");
  assert.equal(tool.editorial_checked_at, null, "automation must not claim a human review");
  const sources = await rows("select source_type, verified_by from tool_sources order by source_type, label");
  assert.deepEqual(sources.map((source) => source.source_type), ["github", "official", "official"]);
  assert.ok(sources.every((source) => source.verified_by === "autopilot"));
  const [price] = await rows("select pricing_model, plan_label from tool_pricing_facts");
  assert.deepEqual(price, { pricing_model: "free", plan_label: "Free, open source (MIT)" });
  assert.equal((await rows("select * from tool_metric_snapshots")).length, 2);
  const [runRow] = await rows("select status, stats from pipeline_runs");
  assert.equal(runRow.status, "succeeded");
  assert.equal(runRow.stats.published, 1);
});

test("reports seven-day star growth from the database view", async () => {
  const { run, rows } = await setup();
  await run(fakeGitHub([repository("acme/docchat", { stars: 4200 })]), good(), new Date(NOW.getTime() - 7 * DAY));
  await run(fakeGitHub([repository("acme/docchat", { stars: 4550 })]), good());
  const [window] = await rows("select metric_key, latest_value::int as latest, baseline_value::int as baseline from tool_metric_windows");
  assert.deepEqual(window, { metric_key: "stars", latest: 4550, baseline: 4200 });
});

test("a second run neither republishes nor re-asks the AI", async () => {
  const { run, rows } = await setup();
  const github = fakeGitHub([repository("acme/docchat")]);
  await run(github, good());
  const second = await run(github, good(), new Date(NOW.getTime() + DAY / 2));
  assert.equal(second.stats.published, 0);
  assert.equal(second.stats.aiCalls, 0);
  assert.equal((await rows("select 1 from tools")).length, 1);
});

test("unsure or sensitive candidates are held with a ready draft, and expire on their own", async () => {
  const { run, rows } = await setup();
  const github = fakeGitHub([
    repository("acme/docchat"),
    repository("acme/scanner", { description: "AI agent for pentesting and offensive security work on your network." }),
  ]);
  const result = await run(github, fakeWriter(() => ({ status: "ok", answer: answer({ confidence: 0.6 }), model: "m" })));
  assert.equal(result.stats.published, 0);
  const held = await rows("select full_name, decision_reasons, draft->>'name' as draft from tool_candidates where status = 'held' order by full_name");
  assert.deepEqual(held.map((row) => row.decision_reasons), [["low_confidence"], ["sensitive_use", "low_confidence"]]);
  assert.equal(held[0].draft, "DocChat");

  await run(fakeGitHub([]), good(), new Date(NOW.getTime() + 31 * DAY));
  const statuses = await rows("select status, decision_reasons from tool_candidates");
  assert.ok(statuses.every((row) => row.status === "rejected" && row.decision_reasons[0] === "expired"));
});

test("rejects what the AI says is not a tool and stops cleanly when the quota ends", async () => {
  const { run, rows } = await setup();
  let calls = 0;
  const github = fakeGitHub([repository("a/one", { stars: 9000, forks: 900 }), repository("b/two"), repository("c/three", { stars: 900 })]);
  const result = await run(github, fakeWriter(() => (++calls === 1
    ? { status: "ok", answer: answer({ is_ai_tool: false }), model: "m" }
    : { status: "unavailable" })));
  assert.equal(result.status, "succeeded");
  assert.equal(calls, 2);
  assert.deepEqual((await rows("select status, count(*)::int as n from tool_candidates group by 1 order by 1")),
    [{ status: "pending", n: 2 }, { status: "rejected", n: 1 }]);
});

test("respects the publish cap and the pause switch", async () => {
  const { run, rows, db } = await setup();
  const github = fakeGitHub(["a/one", "b/two", "c/three"].map((name) => repository(name)));
  await db.exec("update autopilot_settings set max_publish_per_run = 2");
  let index = 0;
  const writer = () => fakeWriter(() => ({ status: "ok", answer: answer({ name: `Tool ${["x", "y", "z", "w"][index++]}` }), model: "m" }));
  assert.equal((await run(github, writer())).stats.published, 2);
  await db.exec("update autopilot_settings set enabled = false");
  const paused = await run(github, writer(), new Date(NOW.getTime() + DAY / 2));
  assert.equal(paused.stats.published, 0);
  assert.ok(paused.stats.metrics > 0, "metrics continue while publishing is paused");
  assert.equal((await rows("select 1 from tools")).length, 2);
});

test("without an AI key it publishes only clear cases, then upgrades them once a key exists", async () => {
  const { run, rows } = await setup();
  const docchat = repository("acme/docchat", { description: "Desktop app that answers questions about your documents with AI." });
  // The default description fits two categories, so it waits like the small project does.
  const github = fakeGitHub([docchat, repository("acme/ambiguous"), repository("acme/small", { ...docchat, full_name: "acme/small", repository_url: "https://github.com/acme/small", stars: 400 })]);
  const first = await run(github, noWriter);
  assert.equal(first.stats.published, 1);
  assert.equal(first.stats.waitingForAi, 2);
  const [template] = await rows("select content_origin, description, name from tools");
  assert.equal(template.content_origin, "template");
  assert.match(template.description, /The maintainers describe Docchat as: “Desktop app/);

  await run(fakeGitHub([docchat]), good(), new Date(NOW.getTime() + DAY / 2));
  const [upgraded] = await rows("select content_origin, name from tools where slug = 'docchat'");
  assert.deepEqual(upgraded, { content_origin: "ai", name: "DocChat" });
});

test("rewrites AI text made with older instructions, but not entries the owner approved", async () => {
  const { run, rows, db } = await setup();
  const github = () => fakeGitHub([repository("acme/docchat")]);
  await run(github(), good());
  await db.exec("update tools set ai_model = 'old-model'");
  const video = () => fakeWriter(() => ({ status: "ok", answer: answer({ category: "video" }), model: "m" }));
  const category = async () => (await rows("select c.slug from tools t join categories c on c.id = t.category_id"))[0].slug;

  await db.exec("update tools set editorial_checked_at = now()");
  assert.equal((await run(github(), video(), new Date(NOW.getTime() + DAY / 2))).stats.upgraded, 0);
  await db.exec("update tools set editorial_checked_at = null");
  assert.equal((await run(github(), video(), new Date(NOW.getTime() + DAY))).stats.upgraded, 1);
  assert.equal(await category(), "video");
  assert.equal((await run(github(), video(), new Date(NOW.getTime() + DAY * 1.5))).stats.aiCalls, 0);

  // A worse second opinion never removes text that is already online, and is not asked for again.
  await db.exec("update tools set ai_model = 'old-model'");
  const unsure = () => fakeWriter(() => ({ status: "ok", answer: answer({ is_ai_tool: false }), model: "m" }));
  const kept = await run(github(), unsure(), new Date(NOW.getTime() + DAY * 2));
  assert.deepEqual([kept.stats.upgraded, kept.stats.retired], [0, 0]);
  assert.equal((await run(github(), unsure(), new Date(NOW.getTime() + DAY * 2.5))).stats.aiCalls, 0);
  assert.deepEqual(await rows("select status, ai_model from tools"), [{ status: "published", ai_model: "old-model#2" }]);
});

test("retires archived and vanished autopilot listings but never editorial ones", async () => {
  const { run, rows, db } = await setup();
  await run(fakeGitHub([repository("acme/docchat")]), good());
  await db.exec(`
    insert into tools (slug, name, canonical_url, category_id, one_liner, description, status)
      select 'manual', 'Manual', 'https://manual.example', id, 'By hand', 'By hand', 'published' from categories limit 1;
    insert into tool_sources (tool_id, source_type, label, source_url, external_id, verified_at)
      select id, 'github', 'Repo', 'https://github.com/gone/manual', 'gone/manual', now() from tools where slug = 'manual';`);
  for (let day = 1; day <= 3; day += 1) await run(fakeGitHub([]), noWriter, new Date(NOW.getTime() + day * DAY));
  const statuses = await rows("select slug, status, disabled_reason from tools order by slug");
  assert.equal(statuses[0].status, "disabled");
  assert.match(statuses[0].disabled_reason, /unreachable/);
  assert.equal(statuses[1].status, "published");
});

test("prepares suggestions: websites get a draft, GitHub links join the queue, corrections are flagged", async () => {
  const { run, rows, db } = await setup();
  await run(fakeGitHub([repository("acme/docchat")]), good());
  await db.exec(`insert into submissions (name, url, reason) values
    ('Writer', 'https://writer.example/?ref=x', 'Helpful for writing emails'),
    ('Repo', 'https://github.com/new/repo', 'Helpful for my daily work'),
    ('Fix', 'https://github.com/acme/docchat', 'The description is out of date')`);
  await run(fakeGitHub([repository("new/repo", { stars: 40 })]), fakeWriter((source) => ({
    status: "ok", model: "m", answer: answer({ name: source.includes("Website title") ? "Writer" : "Repo" }),
  })), new Date(NOW.getTime() + DAY / 2));
  const submissions = await rows("select name, status, decision_reasons[1] as reason, draft->>'canonical_url' as url from submissions order by name");
  assert.deepEqual(submissions, [
    { name: "Fix", status: "held", reason: "about_existing_tool", url: null },
    { name: "Repo", status: "approved", reason: "queued_for_review", url: null },
    { name: "Writer", status: "held", reason: "ready_to_publish", url: "https://writer.example/" },
  ]);
  const [suggested] = await rows("select status, decision_reasons from tool_candidates where full_name = 'new/repo'");
  assert.deepEqual(suggested, { status: "held", decision_reasons: ["below_star_minimum"] });
  assert.equal((await rows("select 1 from tools where status = 'published'")).length, 1, "suggestions never publish themselves");
});

test("one failing stage is reported without losing the others", async () => {
  const { run, rows } = await setup();
  const github = fakeGitHub([repository("acme/docchat")]);
  await run(github, good());
  const broken: GitHub = { ...github, async search() { throw new Error("search is down"); } };
  const result = await run(broken, good(), new Date(NOW.getTime() + DAY / 2));
  assert.equal(result.status, "partial");
  assert.match(result.errors[0], /search is down/);
  assert.equal(result.stats.metrics, 2);
  assert.equal((await rows("select status from pipeline_runs order by started_at desc limit 1"))[0].status, "partial");
});

test("reads past Supabase's 1,000-row response cap", async () => {
  const { database, db } = await setup();
  await db.exec(`insert into tool_candidates (repository_url, full_name, discovery_query)
    select 'https://github.com/o/r' || n, 'o/r' || n, 'test' from generate_series(1, 2300) n`);
  const rows = await database.select("tool_candidates", { select: "id", order: "id.asc" }, 10_000);
  assert.equal(new Set(rows.map((row) => row.id)).size, 2300);
});
