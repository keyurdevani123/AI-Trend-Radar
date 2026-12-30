import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const SEARCHES = [
  "topic:ai-tools",
  "topic:generative-ai",
  "topic:llm",
];
const GITHUB_API = "https://api.github.com";
const PAGE_SIZE = 50;

export function normalizeCandidate(repository, query, capturedAt = new Date().toISOString()) {
  let repositoryUrl;
  try {
    repositoryUrl = new URL(repository?.html_url);
  } catch {
    return null;
  }
  if (
    !repository ||
    repository.fork ||
    repository.archived ||
    typeof repository.full_name !== "string" ||
    repositoryUrl.protocol !== "https:" ||
    repositoryUrl.hostname !== "github.com" ||
    repositoryUrl.pathname.split("/").filter(Boolean).length !== 2
  ) {
    return null;
  }

  return {
    repository_url: repositoryUrl.href.replace(/\/$/, ""),
    full_name: repository.full_name.slice(0, 255),
    description: typeof repository.description === "string" ? repository.description.slice(0, 1000) : null,
    homepage_url:
      typeof repository.homepage === "string" && /^https?:\/\//i.test(repository.homepage)
        ? repository.homepage.slice(0, 500)
        : null,
    owner_login: typeof repository.owner?.login === "string" ? repository.owner.login.slice(0, 100) : null,
    language: typeof repository.language === "string" ? repository.language.slice(0, 100) : null,
    topics: Array.isArray(repository.topics)
      ? repository.topics.filter((topic) => typeof topic === "string").slice(0, 30)
      : [],
    stars: Number.isSafeInteger(repository.stargazers_count) ? repository.stargazers_count : 0,
    forks: Number.isSafeInteger(repository.forks_count) ? repository.forks_count : 0,
    open_issues: Number.isSafeInteger(repository.open_issues_count) ? repository.open_issues_count : 0,
    github_created_at: repository.created_at ?? null,
    github_pushed_at: repository.pushed_at ?? null,
    discovery_query: query,
    last_seen_at: capturedAt,
  };
}

async function fetchWithRetry(url, options, fetchImpl) {
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const response = await fetchImpl(url, options);
    if (response.ok) return response;
    const githubRateLimited = response.status === 403 &&
      response.headers.get("x-ratelimit-remaining") === "0";
    const retryable = response.status === 429 || response.status === 502 ||
      response.status === 503 || githubRateLimited;
    if (!retryable || attempt === 3) {
      throw new Error(`Request failed (${response.status} ${response.statusText}) for ${new URL(url).pathname}`);
    }
    const resetAt = Number(response.headers.get("x-ratelimit-reset"));
    const retryAfter = Number(response.headers.get("retry-after"));
    const resetDelayMs = githubRateLimited && Number.isFinite(resetAt)
      ? Math.max(0, resetAt * 1000 - Date.now())
      : 0;
    const delayMs = Number.isFinite(retryAfter) && retryAfter > 0
      ? Math.min(retryAfter * 1000, 60_000)
      : resetDelayMs > 0
        ? Math.min(resetDelayMs, 60_000)
        : 1000 * (2 ** attempt);
    await new Promise((resolve) => setTimeout(resolve, delayMs));
  }
  throw new Error("Request retry limit reached.");
}

export async function collectCandidates({
  githubToken,
  supabaseUrl,
  supabaseKey,
  fetchImpl = fetch,
  now = new Date(),
}) {
  if (!githubToken || !supabaseUrl || !supabaseKey) {
    throw new Error("GITHUB_TOKEN, SUPABASE_URL, and SUPABASE_SERVICE_ROLE_KEY are required.");
  }
  const capturedAt = now.toISOString();
  const candidates = new Map();

  for (const query of SEARCHES) {
    const searchUrl = new URL(`${GITHUB_API}/search/repositories`);
    searchUrl.searchParams.set("q", query);
    searchUrl.searchParams.set("sort", "stars");
    searchUrl.searchParams.set("order", "desc");
    searchUrl.searchParams.set("per_page", String(PAGE_SIZE));

    const response = await fetchWithRetry(searchUrl, {
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${githubToken}`,
        "X-GitHub-Api-Version": "2022-11-28",
      },
    }, fetchImpl);
    const payload = await response.json();
    if (!Array.isArray(payload.items)) {
      throw new Error("GitHub repository search returned an unexpected response.");
    }
    for (const repository of payload.items) {
      const candidate = normalizeCandidate(repository, query, capturedAt);
      if (candidate) candidates.set(candidate.repository_url, candidate);
    }
  }

  const uniqueCandidates = [...candidates.values()];
  if (uniqueCandidates.length === 0) {
    console.log("No repository candidates found.");
    return 0;
  }

  const apiUrl = supabaseUrl.replace(/\/$/, "");
  const upsertUrl = new URL(`${apiUrl}/rest/v1/tool_candidates`);
  upsertUrl.searchParams.set("on_conflict", "repository_url");
  upsertUrl.searchParams.set("select", "id,repository_url");
  const headers = {
    apikey: supabaseKey,
    Authorization: `Bearer ${supabaseKey}`,
    "Content-Type": "application/json",
    Prefer: "resolution=merge-duplicates,return=representation",
  };

  const response = await fetchWithRetry(upsertUrl, {
    method: "POST",
    headers,
    body: JSON.stringify(uniqueCandidates),
  }, fetchImpl);
  const saved = await response.json();
  if (!Array.isArray(saved) || saved.some((candidate) => typeof candidate.id !== "string")) {
    throw new Error("Supabase candidate upsert returned an unexpected response.");
  }

  const candidateByUrl = new Map(uniqueCandidates.map((candidate) => [candidate.repository_url, candidate]));
  const snapshots = saved.map((candidate) => {
    const source = candidateByUrl.get(candidate.repository_url);
    if (!source) throw new Error("Supabase returned a repository outside the submitted candidate batch.");
    return {
      candidate_id: candidate.id,
      captured_at: capturedAt,
      stars: source.stars,
      forks: source.forks,
      open_issues: source.open_issues,
    };
  });
  const snapshotUrl = new URL(`${apiUrl}/rest/v1/tool_candidate_snapshots`);
  const snapshotResponse = await fetchWithRetry(snapshotUrl, {
    method: "POST",
    headers: { ...headers, Prefer: "resolution=ignore-duplicates,return=minimal" },
    body: JSON.stringify(snapshots),
  }, fetchImpl);

  const retentionCutoff = new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000).toISOString();
  const cleanupUrl = new URL(`${apiUrl}/rest/v1/tool_candidate_snapshots`);
  cleanupUrl.searchParams.set("captured_at", `lt.${retentionCutoff}`);
  await fetchWithRetry(cleanupUrl, {
    method: "DELETE",
    headers: { ...headers, Prefer: "return=minimal" },
  }, fetchImpl);

  console.log(`Collected ${saved.length} GitHub repository candidates for human review.`);
  return saved.length;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  collectCandidates({
    githubToken: process.env.GITHUB_TOKEN,
    supabaseUrl: process.env.SUPABASE_URL,
    supabaseKey: process.env.SUPABASE_SERVICE_ROLE_KEY,
  }).catch((error) => {
    console.error(error instanceof Error ? error.message : "Candidate collection failed.");
    process.exitCode = 1;
  });
}
