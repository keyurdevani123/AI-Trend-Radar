import assert from "node:assert/strict";
import test from "node:test";
import { categories, tools } from "../lib/catalog.ts";
import { seedCatalog } from "../scripts/seed-catalog.mjs";

test("seeds catalog rows idempotently without claiming pricing or verification", async () => {
  const calls = [];
  const fetchImpl = async (input, options) => {
    const url = new URL(input);
    const rows = JSON.parse(options.body);
    calls.push({ url, options, rows });
    const result = url.pathname.endsWith("/categories")
      ? rows.map((row) => ({ id: `category-${row.slug}`, slug: row.slug }))
      : url.pathname.endsWith("/tools")
        ? rows.map((row) => ({ id: `tool-${row.slug}`, slug: row.slug }))
        : rows.map((row, index) => ({ id: `source-${index}`, ...row }));
    return Response.json(result);
  };

  const result = await seedCatalog({
    supabaseUrl: "https://project.supabase.co",
    serviceKey: "server-only-key",
    fetchImpl,
  });

  assert.deepEqual(result, {
    tools: tools.length,
    categories: categories.length,
    sources: tools.reduce((count, tool) => count + tool.sources.length, 0),
  });
  const toolRows = calls.find((call) => call.url.pathname.endsWith("/tools")).rows;
  assert.ok(toolRows.every((row) => !("status" in row)));
  assert.ok(toolRows.every((row) => !("pricing_model" in row) && !("editorial_checked_at" in row)));
  assert.ok(calls.every((call) => call.options.headers.Authorization === "Bearer server-only-key"));
  assert.equal(calls[0].url.searchParams.get("on_conflict"), "slug");
  assert.equal(calls[2].url.searchParams.get("on_conflict"), "tool_id,source_type,source_url");
  assert.match(calls[2].options.headers.Prefer, /resolution=ignore-duplicates/);
});

test("requires server-side database credentials", async () => {
  await assert.rejects(seedCatalog({ supabaseUrl: "", serviceKey: "" }), /required to seed the catalog/);
});
