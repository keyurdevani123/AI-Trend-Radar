import { request, type Fetch } from "./http.ts";
import { repositoryNameFromUrl } from "./github.ts";

export type Story = { id: string; repository: string; points: number };

/** Recent "Show HN" launches that link straight to a GitHub repository. No API key is needed. */
export async function findShowHnRepositories(now: Date, fetchImpl: Fetch = fetch): Promise<Story[]> {
  const since = Math.floor(now.getTime() / 1000) - 21 * 24 * 60 * 60;
  const stories = new Map<string, Story>();
  for (const query of ["AI", "LLM", "agent"]) {
    const url = new URL("https://hn.algolia.com/api/v1/search_by_date");
    for (const [key, value] of Object.entries({
      query, tags: "show_hn", numericFilters: `points>=20,created_at_i>${since}`, hitsPerPage: "100",
    })) url.searchParams.set(key, value);
    const payload = await (await request(url, {}, { fetchImpl })).json() as { hits?: unknown };
    if (!Array.isArray(payload.hits)) throw new Error("Hacker News search returned an unexpected response.");
    for (const hit of payload.hits) {
      const repository = repositoryNameFromUrl(hit?.url);
      const id = String(hit?.objectID ?? "");
      const points = Number(hit?.points);
      if (!repository || !/^\d+$/.test(id) || !Number.isFinite(points)) continue;
      const known = stories.get(repository.toLowerCase());
      if (!known || points > known.points) stories.set(repository.toLowerCase(), { id, repository, points });
    }
  }
  return [...stories.values()];
}

export async function readStory(id: string, fetchImpl: Fetch = fetch): Promise<{ points: number; comments: number } | null> {
  const response = await request(`https://hacker-news.firebaseio.com/v0/item/${id}.json`, {}, { fetchImpl });
  const item = await response.json();
  if (item?.type !== "story" || String(item.id) !== id || !Number.isSafeInteger(item.score)) return null;
  return { points: item.score, comments: Number.isSafeInteger(item.descendants) ? item.descendants : 0 };
}
