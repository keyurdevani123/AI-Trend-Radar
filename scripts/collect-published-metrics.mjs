import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

async function requestWithRetry(url, options, fetchImpl) {
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const response = await fetchImpl(url, options);
    if (response.ok) return response;
    const rateLimited = response.status === 429 ||
      (response.status === 403 && response.headers.get("x-ratelimit-remaining") === "0");
    const retryable = rateLimited || response.status === 502 || response.status === 503;
    if (!retryable || attempt === 3) {
      throw new Error(`Request failed (${response.status}) for ${new URL(url).pathname}`);
    }
    const resetAt = Number(response.headers.get("x-ratelimit-reset"));
    const resetDelay = rateLimited && Number.isFinite(resetAt)
      ? Math.max(0, resetAt * 1000 - Date.now())
      : 0;
    const retryAfter = Number(response.headers.get("retry-after"));
    const delay = retryAfter > 0
      ? Math.min(retryAfter * 1000, 60_000)
      : resetDelay > 0
        ? Math.min(resetDelay, 60_000)
        : 1000 * (2 ** attempt);
    await new Promise((resolvePromise) => setTimeout(resolvePromise, delay));
  }
  throw new Error("Request retry limit reached.");
}

async function readJson(response, label) {
  const payload = await response.json();
  if (!payload || typeof payload !== "object") throw new Error(`Invalid ${label} response.`);
  return payload;
}

function isMatchingGitHubUrl(sourceUrl, externalId) {
  try {
    const url = new URL(sourceUrl);
    const path = url.pathname.split("/").filter(Boolean).map(decodeURIComponent);
    if (path.length === 2 && path[1].endsWith(".git")) path[1] = path[1].slice(0, -4);
    const [owner, repo] = externalId.split("/");
    return url.hostname === "github.com" &&
      path.length === 2 &&
      path[0].toLocaleLowerCase() === owner.toLocaleLowerCase() &&
      path[1].toLocaleLowerCase() === repo.toLocaleLowerCase();
  } catch {
    return false;
  }
}

function isMatchingHackerNewsUrl(sourceUrl, externalId) {
  try {
    const url = new URL(sourceUrl);
    return url.hostname === "news.ycombinator.com" &&
      url.pathname === "/item" &&
      url.searchParams.get("id") === externalId;
  } catch {
    return false;
  }
}

export async function collectPublishedMetrics({
  githubToken = process.env.GITHUB_TOKEN,
  supabaseUrl = process.env.SUPABASE_URL,
  serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY,
  fetchImpl = fetch,
  now = new Date(),
} = {}) {
  if (!githubToken || !supabaseUrl || !serviceKey) {
    throw new Error("GITHUB_TOKEN, SUPABASE_URL, and SUPABASE_SERVICE_ROLE_KEY are required.");
  }
  const baseUrl = supabaseUrl.replace(/\/$/, "");
  const sourceUrl = new URL(`${baseUrl}/rest/v1/tool_sources`);
  sourceUrl.searchParams.set(
    "select",
    "id,tool_id,source_type,label,source_url,external_id,tools!inner(status)",
  );
  sourceUrl.searchParams.set("source_type", "in.(github,hacker_news)");
  sourceUrl.searchParams.set("verified_at", "not.is.null");
  sourceUrl.searchParams.set("tools.status", "eq.published");
  sourceUrl.searchParams.set("limit", "1000");

  const supabaseHeaders = {
    apikey: serviceKey,
    Authorization: `Bearer ${serviceKey}`,
    "Content-Type": "application/json",
  };
  const sourcesResponse = await requestWithRetry(sourceUrl, {
    headers: supabaseHeaders,
    cache: "no-store",
  }, fetchImpl);
  const sourcesPayload = await sourcesResponse.json();
  if (!Array.isArray(sourcesPayload)) throw new Error("Supabase returned invalid GitHub source records.");
  const sources = sourcesPayload.filter((source) =>
    source && typeof source.id === "string" &&
    typeof source.tool_id === "string" &&
    typeof source.external_id === "string" &&
    typeof source.source_url === "string",
  );

  async function pruneOldSnapshots() {
    const cutoff = new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000).toISOString();
    const cleanupUrl = new URL(`${baseUrl}/rest/v1/tool_metric_snapshots`);
    cleanupUrl.searchParams.set("captured_at", `lt.${cutoff}`);
    await requestWithRetry(cleanupUrl, {
      method: "DELETE",
      headers: { ...supabaseHeaders, Prefer: "return=minimal" },
    }, fetchImpl);
  }

  const snapshots = [];
  for (const source of sources) {
    if (source.source_type === "github") {
      if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(source.external_id)) {
        console.warn("Skipping verified GitHub source with invalid repository identifier", { sourceId: source.id });
        continue;
      }
      if (!isMatchingGitHubUrl(source.source_url, source.external_id)) {
        console.warn("Skipping verified GitHub source whose URL does not match its repository identifier", { sourceId: source.id });
        continue;
      }
      const [owner, repo] = source.external_id.split("/");
      const repositoryUrl = new URL(`https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`);
      const response = await requestWithRetry(repositoryUrl, {
        headers: {
          Accept: "application/vnd.github+json",
          Authorization: `Bearer ${githubToken}`,
          "X-GitHub-Api-Version": "2022-11-28",
        },
      }, fetchImpl);
      const repository = await readJson(response, "GitHub repository");
      if (
        repository.archived ||
        repository.full_name?.toLocaleLowerCase() !== source.external_id.toLocaleLowerCase() ||
        !Number.isSafeInteger(repository.stargazers_count) ||
        !Number.isSafeInteger(repository.forks_count)
      ) {
        console.warn("Skipping GitHub repository with mismatched identity or invalid metrics", { sourceId: source.id });
        continue;
      }
      snapshots.push(
        {
          tool_id: source.tool_id,
          source_id: source.id,
          metric_key: "stars",
          metric_value: repository.stargazers_count,
          captured_at: now.toISOString(),
        },
        {
          tool_id: source.tool_id,
          source_id: source.id,
          metric_key: "forks",
          metric_value: repository.forks_count,
          captured_at: now.toISOString(),
        },
      );
    } else if (source.source_type === "hacker_news") {
      if (!/^\d+$/.test(source.external_id)) {
        console.warn("Skipping verified Hacker News source with invalid item identifier", { sourceId: source.id });
        continue;
      }
      if (!isMatchingHackerNewsUrl(source.source_url, source.external_id)) {
        console.warn("Skipping verified Hacker News source whose URL does not match its item identifier", { sourceId: source.id });
        continue;
      }
      const itemUrl = new URL(`https://hacker-news.firebaseio.com/v0/item/${source.external_id}.json`);
      const response = await requestWithRetry(itemUrl, {}, fetchImpl);
      const item = await response.json();
      if (
        !item ||
        item.type !== "story" ||
        String(item.id) !== source.external_id ||
        !Number.isSafeInteger(item.score) ||
        !Number.isSafeInteger(item.descendants)
      ) {
        console.warn("Skipping non-story or incomplete Hacker News item", { sourceId: source.id });
        continue;
      }
      snapshots.push(
        {
          tool_id: source.tool_id,
          source_id: source.id,
          metric_key: "hn_points",
          metric_value: item.score,
          captured_at: now.toISOString(),
        },
        {
          tool_id: source.tool_id,
          source_id: source.id,
          metric_key: "hn_comments",
          metric_value: item.descendants,
          captured_at: now.toISOString(),
        },
      );
    }
  }

  if (snapshots.length === 0) {
    await pruneOldSnapshots();
    console.log("No verified GitHub or Hacker News sources for published tools; collected 0 metric snapshots.");
    return 0;
  }

  const snapshotUrl = new URL(`${baseUrl}/rest/v1/tool_metric_snapshots`);
  const response = await requestWithRetry(snapshotUrl, {
    method: "POST",
    headers: {
      ...supabaseHeaders,
      Prefer: "resolution=ignore-duplicates,return=minimal",
    },
    body: JSON.stringify(snapshots),
  }, fetchImpl);
  await pruneOldSnapshots();
  console.log(`Recorded ${snapshots.length} source-specific metric snapshots for published tools.`);
  return snapshots.length;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  collectPublishedMetrics().catch((error) => {
    console.error(error instanceof Error ? error.message : "Published metric collection failed.");
    process.exitCode = 1;
  });
}
