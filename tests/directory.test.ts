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
        editorial_checked_at: null as string | null,
        content_origin: "editorial",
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
    repositories: [
      { tool_id: "tool-1", language: "Go", topics: ["cli"], license_spdx: "AGPL-3.0-only", github_created_at: "2026-06-01T00:00:00Z" },
    ],
    windows: [
      {
        tool_id: "tool-1",
        source_type: "github",
        source_url: "https://github.com/example/repo",
        repo_pushed_at: "2026-12-28T00:00:00Z",
        latest_value: 1250,
        latest_at: "2026-12-29T00:00:00Z",
        baseline_value: 1000,
        baseline_at: "2026-12-22T00:00:00Z",
      },
    ],
  };
}

test("maps published database records with current cited pricing and repository growth", () => {
  const result = mapDatabaseDirectory(directoryFixture(), now);
  assert.equal(result.status, "ready");
  if (result.status !== "ready") return;
  assert.equal(result.mode, "database");
  assert.equal(result.tools.length, 1);
  assert.equal(result.tools[0].pricing?.model, "paid");
  assert.equal(result.tools[0].pricing?.amount, 10);
  assert.equal(result.tools[0].sources[0].verifiedAt, "2026-12-20T00:00:00Z");
  assert.deepEqual(result.tools[0].signals, {
    stars: 1250,
    starsGained: 250,
    gainedOverDays: 7,
    measuredAt: "2026-12-29T00:00:00Z",
    repoUpdatedAt: "2026-12-28T00:00:00Z",
    repositoryUrl: "https://github.com/example/repo",
  });
  assert.equal(result.categories[0].toolCount, 1);
});

test("does not expose pricing without verified source evidence", () => {
  const input = directoryFixture();
  const unverified = {
    ...input,
    sources: input.sources.map((source) => ({ ...source, verified_at: null })),
  };
  const result = mapDatabaseDirectory(unverified, now);
  assert.equal(result.status, "ready");
  if (result.status !== "ready") return;
  assert.equal(result.tools[0].pricing, null);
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

test("says who vouched for a listing and never credits a person for automated text", () => {
  const reviewer = (content_origin: string, editorial_checked_at: string | null) => {
    const input = directoryFixture();
    Object.assign(input.tools[0], { content_origin, editorial_checked_at });
    const result = mapDatabaseDirectory(input, now);
    return result.status === "ready" ? result.tools[0].reviewedBy : null;
  };
  assert.equal(reviewer("ai", null), "ai");
  assert.equal(reviewer("template", null), "template");
  assert.equal(reviewer("ai", "2026-12-30T00:00:00Z"), "approved");
  assert.equal(reviewer("editorial", null), "editor");
});

test("shows growth as unknown until a comparable older snapshot exists", () => {
  const input = directoryFixture();
  const windows = input.windows.map((window) => ({ ...window, baseline_value: null, baseline_at: null }));
  const result = mapDatabaseDirectory({ ...input, windows }, now);
  assert.equal(result.status === "ready" && result.tools[0].signals?.starsGained, null);
});

test("repository facts are attached, and only free-use licences are named", () => {
  const fixture = directoryFixture();
  const repoOf = (license_spdx: string | null) => {
    fixture.repositories[0].license_spdx = license_spdx!;
    const directory = mapDatabaseDirectory(fixture, now);
    return directory.status === "ready" ? directory.tools[0].repo : undefined;
  };
  assert.deepEqual(repoOf("AGPL-3.0-only"), { language: "Go", license: "AGPL-3.0", topics: ["cli"], createdAt: "2026-06-01T00:00:00Z" });
  assert.equal(repoOf("Elastic-2.0")?.license, null);
  assert.equal(repoOf(null)?.license, null);
});
