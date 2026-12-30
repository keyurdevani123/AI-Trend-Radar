import assert from "node:assert/strict";
import test from "node:test";
import { mapDatabaseDirectory } from "../lib/server/directory.ts";

const now = new Date("2026-12-30T00:00:00.000Z");

function directoryFixture() {
  return {
    categories: [
      { id: "category-1", slug: "coding", name: "Coding", description: "Coding tools", sort_order: 1 },
    ],
    tools: [
      {
        id: "tool-1",
        slug: "example",
        name: "Example",
        canonical_url: "https://example.com",
        category_id: "category-1",
        one_liner: "An example product",
        description: "A carefully described example.",
        audience: "Developers",
        use_cases: ["Write code"],
        limitations: "Check the official site.",
        editorial_checked_at: null,
        created_at: "2026-12-01T00:00:00Z",
      },
    ],
    sources: [
      {
        id: "source-1",
        tool_id: "tool-1",
        source_type: "github",
        label: "Official GitHub repository",
        source_url: "https://github.com/example/repo",
        verified_at: "2026-12-20T00:00:00Z",
      },
      {
        id: "source-2",
        tool_id: "tool-1",
        source_type: "official",
        label: "Official pricing page",
        source_url: "https://example.com/pricing",
        verified_at: "2026-12-20T00:00:00Z",
      },
    ],
    pricing: [
      {
        tool_id: "tool-1",
        source_id: "source-2",
        pricing_model: "paid" as const,
        plan_label: "Pro",
        amount: "10.00",
        currency: "USD",
        billing_period: "month",
        checked_at: "2026-12-20T00:00:00Z",
        valid_until: "2027-01-20T00:00:00Z",
      },
      {
        tool_id: "tool-1",
        source_id: "source-2",
        pricing_model: "free" as const,
        plan_label: "Outdated plan",
        amount: null,
        currency: null,
        billing_period: null,
        checked_at: "2026-11-01T00:00:00Z",
        valid_until: "2026-11-20T00:00:00Z",
      },
    ],
    metrics: [
      {
        tool_id: "tool-1",
        source_id: "source-1",
        metric_key: "stars",
        metric_value: "8",
        captured_at: "2026-12-29T00:00:00Z",
      },
    ],
  };
}

test("maps published database records with current cited pricing and source-specific metrics", () => {
  const result = mapDatabaseDirectory(directoryFixture(), now);
  assert.equal(result.status, "ready");
  if (result.status !== "ready") return;
  assert.equal(result.mode, "database");
  assert.equal(result.tools.length, 1);
  assert.equal(result.tools[0].pricing?.model, "paid");
  assert.equal(result.tools[0].pricing?.amount, 10);
  assert.equal(result.tools[0].sources[0].verifiedAt, "2026-12-20T00:00:00Z");
  assert.equal(result.snapshots[0].source, "github:stars");
  assert.equal(result.categories[0].toolCount, 1);
});

test("does not expose pricing or trend metrics without verified source evidence", () => {
  const input = directoryFixture();
  const unverified = {
    ...input,
    sources: input.sources.map((source) => ({ ...source, verified_at: null })),
  };
  const result = mapDatabaseDirectory(unverified, now);
  assert.equal(result.status, "ready");
  if (result.status !== "ready") return;
  assert.equal(result.tools[0].pricing, null);
  assert.equal(result.snapshots.length, 0);
});

test("does not claim pricing after the fact's validity period", () => {
  const result = mapDatabaseDirectory(directoryFixture(), new Date("2027-02-01T00:00:00Z"));
  assert.equal(result.status, "ready");
  if (result.status !== "ready") return;
  assert.equal(result.tools[0].pricing, null);
});

test("rejects inconsistent foreign-key data instead of hiding a broken catalog", () => {
  const input = directoryFixture();
  input.tools[0].category_id = "missing-category";
  assert.throws(() => mapDatabaseDirectory(input, now), /references a missing category/);
});
