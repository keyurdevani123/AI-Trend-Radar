import assert from "node:assert/strict";
import test from "node:test";
import { collectPublishedMetrics } from "../scripts/collect-published-metrics.mjs";

test("records only verified linked GitHub and Hacker News metrics", async () => {
  const calls = [];
  const fetchImpl = async (input, options = {}) => {
    const url = new URL(input);
    calls.push({ url, options });
    if (url.pathname.endsWith("/tool_sources")) {
      assert.equal(url.searchParams.get("select").includes("source_type"), true);
      return Response.json([
        {
          id: "github-source",
          tool_id: "tool-1",
          source_type: "github",
          external_id: "owner/project",
          source_url: "https://github.com/owner/project",
        },
        {
          id: "hn-source",
          tool_id: "tool-2",
          source_type: "hacker_news",
          external_id: "12345",
          source_url: "https://news.ycombinator.com/item?id=12345",
        },
        {
          id: "mismatched-github-source",
          tool_id: "tool-3",
          source_type: "github",
          external_id: "owner/expected",
          source_url: "https://github.com/owner/other",
        },
      ]);
    }
    if (url.hostname === "api.github.com") {
      assert.equal(options.headers.Authorization, "Bearer test-github-token");
      return Response.json({
        full_name: "owner/project",
        stargazers_count: 100,
        forks_count: 10,
      });
    }
    if (url.hostname === "hacker-news.firebaseio.com") {
      assert.equal(options.headers?.Authorization, undefined);
      return Response.json({
        id: 12345,
        type: "story",
        score: 50,
        descendants: 12,
      });
    }
    if (url.pathname.endsWith("/tool_metric_snapshots")) {
      if (options.method === "DELETE") return new Response(null, { status: 204 });
      const rows = JSON.parse(options.body);
      assert.equal(rows.length, 4);
      assert.deepEqual(rows.map((row) => row.metric_key), ["stars", "forks", "hn_points", "hn_comments"]);
      return new Response(null, { status: 201 });
    }
    throw new Error(`Unexpected request ${url}`);
  };

  const count = await collectPublishedMetrics({
    githubToken: "test-github-token",
    supabaseUrl: "https://project.supabase.co",
    serviceKey: "server-only-key",
    fetchImpl,
    now: new Date("2026-12-30T00:00:00.000Z"),
  });
  assert.equal(count, 4);
  assert.equal(calls.length, 5);
});

test("does not fabricate metrics when no verified sources are linked", async () => {
  const fetchImpl = async (input) => {
    const url = new URL(input);
    if (url.pathname.endsWith("/tool_sources")) return Response.json([]);
    if (url.pathname.endsWith("/tool_metric_snapshots")) return new Response(null, { status: 204 });
    throw new Error(`Unexpected request ${url}`);
  };
  const count = await collectPublishedMetrics({
    githubToken: "token",
    supabaseUrl: "https://project.supabase.co",
    serviceKey: "key",
    fetchImpl,
  });
  assert.equal(count, 0);
});
