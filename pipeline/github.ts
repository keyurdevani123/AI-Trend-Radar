import { HttpError, request, type Fetch } from "./http.ts";

export type Repository = {
  repository_url: string;
  full_name: string;
  description: string | null;
  homepage_url: string | null;
  owner_login: string | null;
  language: string | null;
  topics: string[];
  stars: number;
  forks: number;
  open_issues: number;
  github_created_at: string | null;
  github_pushed_at: string | null;
  license_spdx: string | null;
};
export type RepositoryState = Repository & { archived: boolean; fork: boolean };

const API = "https://api.github.com";
const REPOSITORY_NAME = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
const BATCH = 40;

/** Accepts only `https://github.com/owner/repo` style links. */
export function repositoryNameFromUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  const path = url.pathname.split("/").filter(Boolean);
  if (!["github.com", "www.github.com"].includes(url.hostname) || path.length < 2) return null;
  const name = `${path[0]}/${path[1].replace(/\.git$/, "")}`;
  const reserved = ["features", "topics", "orgs", "marketplace", "sponsors", "collections", "apps", "about", "settings"];
  return REPOSITORY_NAME.test(name) && !reserved.includes(path[0].toLowerCase()) ? name : null;
}

const text = (value: unknown, max: number) =>
  typeof value === "string" && value.trim() ? value.trim().slice(0, max) : null;
const count = (value: unknown) => (Number.isSafeInteger(value) && Number(value) >= 0 ? Number(value) : 0);
const license = (value: unknown) =>
  typeof value === "string" && value !== "NOASSERTION" && value !== "NONE" ? value.slice(0, 60) : null;

type Json = Record<string, any>; // eslint-disable-line -- external payloads are normalised field by field

/** Normalises the REST repository shape. Returns null for anything that is not a plain repository. */
export function fromRest(payload: Json): RepositoryState | null {
  const name = repositoryNameFromUrl(payload?.html_url);
  if (!name || name.toLowerCase() !== String(payload.full_name).toLowerCase()) return null;
  return {
    repository_url: `https://github.com/${name}`,
    full_name: name.slice(0, 255),
    description: text(payload.description, 1000),
    homepage_url: /^https?:\/\//i.test(payload.homepage ?? "") ? text(payload.homepage, 500) : null,
    owner_login: text(payload.owner?.login, 100),
    language: text(payload.language, 100),
    topics: (Array.isArray(payload.topics) ? payload.topics : [])
      .filter((topic: unknown) => typeof topic === "string").slice(0, 30),
    stars: count(payload.stargazers_count),
    forks: count(payload.forks_count),
    open_issues: count(payload.open_issues_count),
    github_created_at: payload.created_at ?? null,
    github_pushed_at: payload.pushed_at ?? null,
    license_spdx: license(payload.license?.spdx_id),
    archived: Boolean(payload.archived),
    fork: Boolean(payload.fork),
  };
}

const GRAPHQL_FIELDS = `
  nameWithOwner url description homepageUrl isArchived isFork stargazerCount forkCount createdAt pushedAt
  owner { login } primaryLanguage { name } licenseInfo { spdxId } issues(states: OPEN) { totalCount }
  repositoryTopics(first: 20) { nodes { topic { name } } }`;

const fromGraphql = (node: Json) => fromRest({
  html_url: node.url,
  full_name: node.nameWithOwner,
  description: node.description,
  homepage: node.homepageUrl,
  owner: node.owner,
  language: node.primaryLanguage?.name,
  topics: node.repositoryTopics?.nodes?.map((item: Json) => item.topic.name),
  stargazers_count: node.stargazerCount,
  forks_count: node.forkCount,
  open_issues_count: node.issues?.totalCount,
  created_at: node.createdAt,
  pushed_at: node.pushedAt,
  license: { spdx_id: node.licenseInfo?.spdxId },
  archived: node.isArchived,
  fork: node.isFork,
});

export type GitHub = {
  search(query: string, page: number, pageSize: number): Promise<RepositoryState[]>;
  /** Keys are lower-cased requested names. Missing or private repositories are null. */
  repositories(names: string[]): Promise<Map<string, RepositoryState | null>>;
  readme(name: string): Promise<string>;
};

export function createGitHub(token: string | undefined, fetchImpl: Fetch = fetch): GitHub {
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "ai-trend-radar",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };

  async function viaRest(names: string[]) {
    const found = new Map<string, RepositoryState | null>();
    for (const name of names) {
      try {
        const response = await request(`${API}/repos/${name}`, { headers }, { fetchImpl });
        const repository = fromRest(await response.json());
        found.set(name.toLowerCase(), repository);
      } catch (error) {
        if (!(error instanceof HttpError) || ![404, 451].includes(error.status)) throw error;
        found.set(name.toLowerCase(), null);
      }
    }
    return found;
  }

  async function viaGraphql(names: string[]) {
    const found = new Map<string, RepositoryState | null>();
    for (let start = 0; start < names.length; start += BATCH) {
      const batch = names.slice(start, start + BATCH);
      const query = `query {${batch.map((name, index) => {
        const [owner, repo] = name.split("/");
        return `r${index}: repository(owner: ${JSON.stringify(owner)}, name: ${JSON.stringify(repo)}) {${GRAPHQL_FIELDS}}`;
      }).join("\n")}}`;
      const response = await request(`${API}/graphql`, {
        method: "POST",
        headers: { ...headers, "Content-Type": "application/json" },
        body: JSON.stringify({ query }),
      }, { fetchImpl, timeoutMs: 45_000 });
      const payload = await response.json() as Json;
      // A partial response is normal: deleted repositories come back as null plus a NOT_FOUND error.
      const failure = payload.errors?.find((error: Json) => error.type !== "NOT_FOUND");
      if (!payload.data || failure) throw new Error(`GitHub GraphQL failed: ${failure?.message ?? "no data"}`);
      batch.forEach((name, index) => {
        const node = payload.data[`r${index}`];
        found.set(name.toLowerCase(), node ? fromGraphql(node) : null);
      });
    }
    return found;
  }

  return {
    async search(query, page, pageSize) {
      const url = new URL(`${API}/search/repositories`);
      for (const [key, value] of Object.entries({
        q: query, sort: "stars", order: "desc", per_page: String(pageSize), page: String(page),
      })) url.searchParams.set(key, value);
      const payload = await (await request(url, { headers }, { fetchImpl })).json() as Json;
      if (!Array.isArray(payload.items)) throw new Error("GitHub search returned an unexpected response.");
      return payload.items.map(fromRest).filter((item: RepositoryState | null): item is RepositoryState => item !== null);
    },
    async repositories(names) {
      const unique = [...new Set(names.filter((name) => REPOSITORY_NAME.test(name)))];
      if (!token) return viaRest(unique);
      // One GraphQL call covers 40 repositories; REST is the slower path if that API has trouble.
      return viaGraphql(unique).catch(() => viaRest(unique));
    },
    async readme(name) {
      try {
        const response = await request(`${API}/repos/${name}/readme`, {
          headers: { ...headers, Accept: "application/vnd.github.raw+json" },
        }, { fetchImpl });
        return cleanMarkdown(await response.text());
      } catch (error) {
        if (error instanceof HttpError && error.status === 404) return "";
        throw error;
      }
    },
  };
}

/** Reduces a README to plain prose so the model sees claims rather than badges and markup. */
export function cleanMarkdown(markdown: string): string {
  return markdown
    .slice(0, 60_000)
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/<[^>]+>/g, " ")
    .replace(/https?:\/\/\S+/g, " ")
    .replace(/[*_`#>|]+/g, " ")
    .replace(/[ \t]+/g, " ")
    .replace(/ (?=[.,:;!?)])/g, "")
    .replace(/\s*\n\s*/g, "\n")
    .trim();
}
