import { appendFileSync, existsSync } from "node:fs";
import { createDatabase, readOnly } from "../pipeline/database.ts";
import { createGitHub } from "../pipeline/github.ts";
import { runPipeline } from "../pipeline/run.ts";

// Uses Node only, so the scheduled job needs no package install.
if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const env = process.env;
const dryRun = process.argv.includes("--dry-run");

async function main() {
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    throw new Error("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required.");
  }
  if (!env.GITHUB_TOKEN && !dryRun) throw new Error("GITHUB_TOKEN is required.");
  const live = createDatabase(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
  const result = await runPipeline({
    database: dryRun ? readOnly(live, (message) => console.log(`[dry run] ${message}`)) : live,
    github: createGitHub(env.GITHUB_TOKEN),
    env,
    log: console.log,
  });

  const { stats } = result;
  const summary = [
    `Autopilot run: ${result.status}`,
    `Published ${stats.published}, held for you ${stats.held}, rejected ${stats.rejected}, duplicates ${stats.duplicates}`,
    `Found ${stats.discovered} candidates, recorded ${stats.metrics} metrics, retired ${stats.retired} listings`,
    `Refreshed ${stats.upgraded} older listings`,
    `AI calls ${stats.aiCalls}, waiting for an AI key ${stats.waitingForAi}`,
    ...result.warnings.map((warning) => `AI: ${warning}`),
    ...result.errors.map((error) => `Problem: ${error}`),
  ];
  console.log(summary.join("\n"));
  if (env.GITHUB_STEP_SUMMARY) appendFileSync(env.GITHUB_STEP_SUMMARY, `${summary.map((line) => `- ${line}`).join("\n")}\n`);
  // A non-zero exit makes GitHub email the repository owner, which is the free alerting channel.
  if (result.status !== "succeeded") process.exitCode = 1;
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Autopilot failed.");
  process.exitCode = 1;
});
