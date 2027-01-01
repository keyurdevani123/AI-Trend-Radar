import { DAY_MS, LIMITS } from "./config.ts";
import { messageOf, type Context } from "./context.ts";
import { repositoryNameFromUrl } from "./github.ts";
import { readStory } from "./hacker-news.ts";

type Source = { id: string; tool_id: string; source_type: string; source_url: string; external_id: string | null };

/** Records stars for every published repository, renews licence facts, and retires dead listings. */
export async function recordMetrics(context: Context): Promise<void> {
  const { database, github, now, stats } = context;
  const sources = await database.select<Source>("tool_sources", {
    select: "id,tool_id,source_type,source_url,external_id,tools!inner(status)",
    source_type: "in.(github,hacker_news)",
    verified_at: "not.is.null",
    "tools.status": "eq.published",
    order: "id.asc",
  }, 10_000);
  const capturedAt = now.toISOString();

  const repositories = sources.filter((source) => source.source_type === "github" && source.external_id !== null &&
    repositoryNameFromUrl(source.source_url)?.toLowerCase() === source.external_id.toLowerCase());
  if (repositories.length > 0) {
    const states = await github.repositories(repositories.map((source) => source.external_id!));
    const result = await database.rpc<{ recorded: number; retired: number }>("record_repository_checks", {
      p_captured_at: capturedAt,
      p_rows: repositories.map((source) => {
        const state = states.get(source.external_id!.toLowerCase());
        return state
          ? {
              source_id: source.id, found: true, archived: state.archived, stars: state.stars,
              forks: state.forks, pushed_at: state.github_pushed_at, license_spdx: state.license_spdx,
            }
          : { source_id: source.id, found: false };
      }),
    });
    stats.metrics += result.recorded;
    stats.retired += result.retired;
  }

  const stories = [];
  for (const source of sources) {
    if (source.source_type !== "hacker_news" || !/^\d+$/.test(source.external_id ?? "")) continue;
    if (source.source_url !== `https://news.ycombinator.com/item?id=${source.external_id}`) continue;
    try {
      const story = await readStory(source.external_id!, context.fetchImpl);
      if (!story) continue;
      const base = { tool_id: source.tool_id, source_id: source.id, captured_at: capturedAt };
      stories.push({ ...base, metric_key: "hn_points", metric_value: story.points });
      stories.push({ ...base, metric_key: "hn_comments", metric_value: story.comments });
    } catch (error) {
      context.errors.push(`Hacker News story ${source.external_id}: ${messageOf(error)}`);
    }
  }
  if (stories.length > 0) await database.insert("tool_metric_snapshots", stories);
  stats.metrics += stories.length;
}

/** Keeps the free database small and closes questions the owner chose not to answer. */
export async function housekeeping({ database, now }: Context): Promise<void> {
  const before = (days: number) => `lt.${new Date(now.getTime() - days * DAY_MS).toISOString()}`;
  const expired = { status: "rejected", decision_reasons: ["expired"], draft: null };
  await database.update("tool_candidates", { status: "eq.held", evaluated_at: before(LIMITS.heldExpiresAfterDays) }, expired);
  await database.update("submissions", { status: "eq.held", evaluated_at: before(LIMITS.heldExpiresAfterDays) }, expired);
  await database.remove("tool_candidate_snapshots", { captured_at: before(LIMITS.candidateHistoryDays) });
  await database.remove("tool_metric_snapshots", { captured_at: before(LIMITS.metricHistoryDays) });
  await database.remove("tool_candidates", { status: "eq.pending", last_seen_at: before(LIMITS.unseenCandidateDays) });
  await database.remove("pipeline_runs", { started_at: before(LIMITS.metricHistoryDays) });
}
