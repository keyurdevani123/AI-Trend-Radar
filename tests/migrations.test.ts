import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createDatabase } from "../pipeline/database.ts";
import { runPipeline } from "../pipeline/run.ts";
import { fakeGitHub, noWriter } from "./helpers/fakes.ts";
import { startSupabase } from "./helpers/supabase.ts";

const autopilot = readFileSync(new URL("../supabase/migrations/20261231090000_autopilot.sql", import.meta.url), "utf8");

test("the autopilot migration keeps existing rows and can be re-run", async () => {
  const { db } = await startSupabase({ migrations: false });
  await db.exec(`
    insert into categories (slug, name, sort_order) values ('coding', 'Coding', 0);
    insert into tools (slug, name, canonical_url, category_id, one_liner, description, status)
      select 'cursor', 'Cursor', 'https://cursor.com', id, 'Editor', 'Editor', 'published' from categories;
    insert into tool_candidates (repository_url, full_name, discovery_query) values ('https://github.com/a/b', 'a/b', 'topic:llm');`);
  await db.exec(autopilot);
  await db.exec(autopilot);
  const { rows } = await db.query<Record<string, unknown>>(
    "select (select content_origin from tools) as origin, (select status from tool_candidates) as status, (select count(*)::int from autopilot_settings) as settings");
  assert.deepEqual(rows[0], { origin: "editorial", status: "pending", settings: 1 });
});

test("public roles cannot read private tables or call publishing functions", async () => {
  const { db } = await startSupabase();
  for (const table of ["tool_candidates", "submissions", "pipeline_runs", "autopilot_settings", "admin_audit", "tool_metric_windows"]) {
    await assert.rejects(db.transaction(async (tx) => {
      await tx.exec("set local role anon");
      await tx.query(`select * from ${table}`);
    }), /permission denied/, table);
  }
  await assert.rejects(db.transaction(async (tx) => {
    await tx.exec("set local role anon");
    await tx.query("select publish_listing('{}'::jsonb, 'admin', gen_random_uuid())");
  }), /permission denied/);
});

test("the pipeline names the missing migration instead of failing obscurely", async () => {
  const { fetch } = await startSupabase({ migrations: false });
  await assert.rejects(
    runPipeline({ database: createDatabase("https://x.supabase.co", "k", fetch), github: fakeGitHub([]), writer: noWriter }),
    /Run supabase\/migrations\/20261231090000_autopilot\.sql/,
  );
});
