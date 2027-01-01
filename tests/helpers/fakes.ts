import type { AiAnswer } from "../../pipeline/profile.ts";
import type { GitHub, RepositoryState } from "../../pipeline/github.ts";
import type { Description, Writer } from "../../pipeline/ai.ts";

/** Kept in the past so a test fails if pipeline logic mixes the run's clock with the database clock. */
export const NOW = new Date("2026-12-28T06:00:00.000Z");

export function repository(name: string, overrides: Partial<RepositoryState> = {}): RepositoryState {
  return {
    repository_url: `https://github.com/${name}`,
    full_name: name,
    description: "Desktop app that lets you chat with your documents using local AI models.",
    homepage_url: null,
    owner_login: name.split("/")[0],
    language: "TypeScript",
    topics: ["ai-tools", "rag"],
    stars: 4200,
    forks: 380,
    open_issues: 12,
    github_created_at: "2025-06-01T00:00:00Z",
    github_pushed_at: "2026-12-27T00:00:00Z",
    license_spdx: "MIT",
    archived: false,
    fork: false,
    ...overrides,
  };
}

export const README = "DocChat is a desktop app for private document chat. Drop in PDF files and ask questions about them. " +
  "Answers include links to the page they came from. It needs 8 GB of memory and runs on Windows, macOS and Linux.";

export function answer(overrides: Partial<AiAnswer> = {}): AiAnswer {
  return {
    is_ai_tool: true,
    listing_type: "application",
    risk_flags: [],
    confidence: 0.93,
    job: "ask questions about documents",
    category: "knowledge-search",
    name: "DocChat",
    one_liner: "A desktop app for asking questions about your own documents.",
    description: "DocChat is a desktop app for private document chat. You add PDF files and ask questions about them in plain language, " +
      "and each answer links back to the page it came from. It uses AI models on your own computer and runs on Windows, macOS and Linux.",
    audience: "People who need quick answers from their own files.",
    use_cases: ["Ask questions about PDF files", "Find the source page for an answer", "Review private documents offline"],
    limitations: "It needs 8 GB of memory, so older laptops may struggle.",
    evidence: ["DocChat is a desktop app for private document chat.", "Drop in PDF files and ask questions about them."],
    ...overrides,
  };
}

export function fakeGitHub(repositories: RepositoryState[], readme = README): GitHub {
  const byName = new Map(repositories.map((item) => [item.full_name.toLowerCase(), item]));
  return {
    async search(_query, page) { return page === 1 ? repositories : []; },
    async repositories(names) {
      return new Map(names.map((name) => [name.toLowerCase(), byName.get(name.toLowerCase()) ?? null]));
    },
    async readme() { return readme; },
  };
}

export function fakeWriter(describe: (source: string) => Description): Writer {
  let calls = 0;
  return {
    configured: true,
    warnings: [],
    get calls() { return calls; },
    async describe(source) { calls += 1; return describe(source); },
  };
}
export const noWriter: Writer = {
  configured: false, calls: 0, warnings: [], async describe() { return { status: "unavailable" }; },
};
/** No Hacker News launches, and every website answers. */
export const quietWeb = (async (input: string | URL) => {
  const url = new URL(input);
  if (url.hostname === "hn.algolia.com") return Response.json({ hits: [] });
  return new Response(`<title>Site</title><body>${"Useful AI writing assistant for teams. ".repeat(20)}</body>`, {
    headers: { "content-type": "text/html" },
  });
}) as typeof fetch;
export const publicDns = async () => ["93.184.216.34"];
