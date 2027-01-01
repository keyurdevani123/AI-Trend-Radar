import { randomUUID } from "node:crypto";
import { createWriter, providersFromEnv, type Writer } from "./ai.ts";
import { LIMITS, type Settings } from "./config.ts";
import { emptyStats, messageOf, type Context, type Stats } from "./context.ts";
import { type Database } from "./database.ts";
import { discover } from "./discover.ts";
import type { GitHub } from "./github.ts";
import { HttpError, type Fetch } from "./http.ts";
import { housekeeping, recordMetrics } from "./maintain.ts";
import { reviewCandidates, upgradeTemplates } from "./review.ts";
import { prepareSubmissions } from "./submissions.ts";
import type { Resolve } from "./website.ts";

export type RunResult = { status: "succeeded" | "partial" | "failed"; stats: Stats; errors: string[]; warnings: string[] };

async function readSettings(database: Database): Promise<Settings> {
  let rows: Settings[];
  try {
    rows = await database.select<Settings>("autopilot_settings", { select: "*" }, 1);
  } catch (error) {
    if (error instanceof HttpError && error.status === 404) {
      throw new Error("The autopilot tables are missing. Run supabase/migrations/20261231090000_autopilot.sql in the Supabase SQL editor.");
    }
    throw error;
  }
  if (!rows[0]) throw new Error("autopilot_settings has no row. Re-run the autopilot migration.");
  return { ...rows[0], min_confidence: Number(rows[0].min_confidence) };
}

/** Runs every stage. One failing stage never blocks the others, so a GitHub outage cannot lose a day of metrics. */
export async function runPipeline(options: {
  database: Database;
  github: GitHub;
  env?: Record<string, string | undefined>;
  writer?: Writer;
  settings?: Settings;
  fetchImpl?: Fetch;
  resolve?: Resolve;
  now?: Date;
  log?: (message: string) => void;
}): Promise<RunResult> {
  const { database, github, env = {}, fetchImpl = fetch, now = new Date(), log = () => undefined } = options;
  const settings = options.settings ?? await readSettings(database);
  const writer = options.writer ?? createWriter(providersFromEnv(env), { fetchImpl, maxCalls: LIMITS.aiCallsPerRun });
  const context: Context = {
    database, github, writer, fetchImpl, resolve: options.resolve, settings, now, stats: emptyStats(), errors: [], log,
  };
  const runId = randomUUID();
  await database.insert("pipeline_runs", [{ id: runId, started_at: now.toISOString() }]);

  const stages: [string, (context: Context) => Promise<void>][] = [
    ["Metrics", recordMetrics],
    ["Discovery", discover],
    ...(settings.enabled
      ? [["Suggestions", prepareSubmissions], ["Review", reviewCandidates], ["Upgrades", upgradeTemplates]] as [string, (context: Context) => Promise<void>][]
      : []),
    ["Housekeeping", housekeeping],
  ];
  let failures = 0;
  for (const [name, stage] of stages) {
    try {
      await stage(context);
    } catch (error) {
      failures += 1;
      context.errors.push(`${name}: ${messageOf(error)}`);
    }
  }
  if (!settings.enabled) log("Autopilot is paused; only metrics and discovery ran.");
  context.stats.aiCalls = writer.calls;
  // Used-up quota is routine, but a rejected key or retired model needs the owner.
  context.errors.push(...writer.warnings.filter((warning) => /: error 4\d\d/.test(warning)));

  const status = failures === stages.length ? "failed" : context.errors.length ? "partial" : "succeeded";
  await database.update("pipeline_runs", { id: `eq.${runId}` }, {
    finished_at: new Date().toISOString(),
    status,
    stats: { ...context.stats, aiConfigured: writer.configured, warnings: writer.warnings },
    errors: context.errors.slice(0, 20),
  });
  return { status, stats: context.stats, errors: context.errors, warnings: writer.warnings };
}
