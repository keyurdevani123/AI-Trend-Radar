import { DAY_MS, LIMITS, SEARCH_TOPICS } from "./config.ts";
import { messageOf, type Context } from "./context.ts";
import type { Repository, RepositoryState } from "./github.ts";
import { findShowHnRepositories, type Story } from "./hacker-news.ts";
import { assessRepository } from "./rules.ts";

export function candidateRow({ archived: _archived, fork: _fork, ...repository }: RepositoryState): Repository {
  return repository;
}

/** Finds repositories and records star history for those still waiting. Obvious non-tools are never stored. */
export async function discover(context: Context): Promise<void> {
  const { database, github, settings, now } = context;
  const page = (Math.floor(now.getTime() / (DAY_MS / 2)) % LIMITS.searchPages) + 1;
  const createdAfter = new Date(now.getTime() - LIMITS.freshWindowDays * DAY_MS).toISOString().slice(0, 10);
  const found = new Map<string, { repository: RepositoryState; query: string }>();
  const stories = new Map<string, Story>();

  for (const topic of SEARCH_TOPICS) {
    const established = `topic:${topic} stars:>=${settings.min_stars}`;
    for (const [query, queryPage] of [[established, page], [`${established} created:>=${createdAfter}`, 1]] as const) {
      try {
        for (const repository of await github.search(query, queryPage, LIMITS.searchPageSize)) {
          found.set(repository.repository_url.toLowerCase(), { repository, query: `topic:${topic}` });
        }
      } catch (error) {
        context.errors.push(`Search "${query}": ${messageOf(error)}`);
      }
    }
  }
  try {
    const launches = await findShowHnRepositories(now, context.fetchImpl);
    const repositories = await github.repositories(launches.map((story) => story.repository));
    for (const story of launches) {
      const repository = repositories.get(story.repository.toLowerCase());
      if (!repository) continue;
      const key = repository.repository_url.toLowerCase();
      stories.set(key, story);
      found.set(key, { repository, query: "show_hn" });
    }
  } catch (error) {
    context.errors.push(`Hacker News discovery: ${messageOf(error)}`);
  }

  const lastSeen = now.toISOString();
  const fromSearch = [];
  const fromHackerNews = [];
  for (const [key, { repository, query }] of found) {
    const story = stories.get(key);
    const { verdict } = assessRepository(repository, settings, now, { launchedOnHn: Boolean(story) });
    if (verdict === "reject" || verdict === "defer") continue;
    const row = { ...candidateRow(repository), discovery_query: query, last_seen_at: lastSeen };
    if (story) fromHackerNews.push({ ...row, origin: "hacker_news", hn_story_id: story.id });
    else fromSearch.push(row);
  }

  const starsByUrl = new Map([...found.values()].map(({ repository }) => [repository.repository_url, repository]));
  for (const rows of [fromSearch, fromHackerNews]) {
    if (rows.length === 0) continue;
    const saved = await database.upsert<{ id: string; repository_url: string; status: string }>(
      "tool_candidates", "repository_url", rows, "id,repository_url,status",
    );
    await database.insert("tool_candidate_snapshots", saved
      .filter((candidate) => candidate.status === "pending" || candidate.status === "held")
      .flatMap((candidate) => {
        const repository = starsByUrl.get(candidate.repository_url);
        return repository ? [{
          candidate_id: candidate.id,
          captured_at: lastSeen,
          stars: repository.stars,
          forks: repository.forks,
          open_issues: repository.open_issues,
        }] : [];
      }));
    context.stats.discovered += rows.length;
  }
}
