import assert from "node:assert/strict";
import test from "node:test";
import { collectCandidates, normalizeCandidate } from "../scripts/collect-github-candidates.mjs";

test("normalizes candidate metadata without treating homepage as verified product facts", () => {
  const candidate = normalizeCandidate({
    full_name: "owner/ai-tool",
    html_url: "https://github.com/owner/ai-tool",
    homepage: "https://example.com",
    description: "A useful candidate",
    owner: { login: "owner" },
    topics: ["ai-tools", 3],
    stargazers_count: 21,
    forks_count: 4,
    open_issues_count: 2,
    created_at: "2026-01-01T00:00:00Z",
    pushed_at: "2026-12-01T00:00:00Z",
  }, "topic:ai-tools", "2026-12-17T00:00:00.000Z");

  assert.equal(candidate.full_name, "owner/ai-tool");
  assert.equal(candidate.stars, 21);
  assert.deepEqual(candidate.topics, ["ai-tools"]);
  assert.equal(candidate.homepage_url, "https://example.com");
  assert.equal(candidate.status, undefined);
});

test("ignores forks, archived repositories, and off-domain repository links", () => {
  const base = { full_name: "owner/repo", html_url: "https://github.com/owner/repo" };
  assert.equal(normalizeCandidate({ ...base, fork: true }, "topic:llm"), null);
  assert.equal(normalizeCandidate({ ...base, archived: true }, "topic:llm"), null);
  assert.equal(normalizeCandidate({ ...base, html_url: "https://github.com.attacker.test/owner/repo" }, "topic:llm"), null);
});

test("collects deduplicated repositories and persists a history snapshot", async () => {
  const calls = [];
  const repo = {
    full_name: "owner/ai-tool",
    html_url: "https://github.com/owner/ai-tool",
    owner: { login: "owner" },
    stargazers_count: 21,
    forks_count: 4,
    open_issues_count: 2,
  };
  const fetchImpl = async (input, options = {}) => {
    const url = new URL(input);
    calls.push({ url, options });
    if (url.hostname === "api.github.com") {
      return Response.json({ items: [repo] });
    }
    if (url.pathname.endsWith("/tool_candidates")) {
      const submitted = JSON.parse(options.body);
      assert.equal(submitted.length, 1);
      return Response.json([{ id: "candidate-id", repository_url: submitted[0].repository_url }]);
    }
    if (url.pathname.endsWith("/tool_candidate_snapshots") && options.method === "DELETE") {
      return new Response(null, { status: 204 });
    }
    if (url.pathname.endsWith("/tool_candidate_snapshots")) {
      const snapshots = JSON.parse(options.body);
      assert.equal(snapshots.length, 1);
      assert.equal(snapshots[0].stars, 21);
      return new Response(null, { status: 201 });
    }
    throw new Error(`Unexpected request: ${url.pathname}`);
  };

  const count = await collectCandidates({
    githubToken: "test-token",
    supabaseUrl: "https://database.example",
    supabaseKey: "server-key",
    fetchImpl,
    now: new Date("2026-12-17T00:00:00.000Z"),
  });
  assert.equal(count, 1);
  assert.equal(calls.filter((call) => call.url.hostname === "api.github.com").length, 3);
  assert.equal(calls.length, 6);
});
