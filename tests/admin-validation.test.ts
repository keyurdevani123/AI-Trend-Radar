import assert from "node:assert/strict";
import test from "node:test";
import {
  parseCatalogToolInput,
  parsePricingInput,
  parseSourceInput, parseAutopilotSettings, parseReviewAction, sourceIdentityMatches } from "../lib/server/admin-validation.ts";

const validTool = {
  name: "Example Tool",
  slug: "example-tool",
  canonical_url: "https://example.com/",
  category_id: "a2ca4d47-5b8a-43f3-ae35-91903aa83d89",
  one_liner: "An example tool for a focused workflow.",
  description: "A longer description of the tool.",
  audience: "People trying the workflow.",
  use_cases: ["Try the primary workflow"],
  limitations: "Review output before using it.",
  status: "draft",
};

test("catalog tool input requires a safe canonical HTTPS URL and valid fields", () => {
  assert.equal(parseCatalogToolInput(validTool)?.slug, "example-tool");
  assert.equal(parseCatalogToolInput({ ...validTool, canonical_url: "http://example.com" }), null);
  assert.equal(parseCatalogToolInput({ ...validTool, slug: "Example Tool" }), null);
  assert.equal(parseCatalogToolInput({ ...validTool, use_cases: [" "] }), null);
});

test("GitHub and Hacker News sources require exact external identity formats", () => {
  const base = {
    tool_id: "a2ca4d47-5b8a-43f3-ae35-91903aa83d89",
    label: "Repository",
    source_url: "https://github.com/owner/project",
    source_type: "github",
    external_id: "owner/project",
  };
  assert.equal(parseSourceInput(base)?.external_id, "owner/project");
  assert.equal(parseSourceInput({ ...base, external_id: "owner" }), null);
  assert.equal(parseSourceInput({
    ...base,
    source_type: "hacker_news",
    source_url: "https://news.ycombinator.com/item?id=123",
    external_id: "not-a-story-id",
  }), null);
});

test("pricing facts require valid model, date, and consistent amount/currency", () => {
  const validPricing = {
    tool_id: "a2ca4d47-5b8a-43f3-ae35-91903aa83d89",
    source_id: "d5a337df-f1d1-4f78-b2f4-7ed2caf99e17",
    pricing_model: "freemium",
    plan_label: "Free tier",
    amount: null,
    currency: null,
    billing_period: null,
    valid_until: "2027-01-15T00:00:00.000Z",
  };
  assert.equal(parsePricingInput(validPricing)?.plan_label, "Free tier");
  assert.equal(parsePricingInput({ ...validPricing, amount: 10 }), null);
  assert.equal(parsePricingInput({ ...validPricing, valid_until: "not-a-date" }), null);
});

test("review actions accept only known kinds, actions, and ids", () => {
  const id = "3f2c8f0e-1111-4222-8333-444455556666";
  assert.deepEqual(parseReviewAction({ kind: "candidate", id, action: "publish" }), { kind: "candidate", id, action: "publish" });
  assert.deepEqual(parseReviewAction({ kind: "tool", id, action: "unpublish" }), { kind: "tool", id, action: "unpublish" });
  assert.equal(parseReviewAction({ kind: "tool", id, action: "publish" }), null);
  assert.equal(parseReviewAction({ kind: "submission", id: "1 or 1=1", action: "dismiss" }), null);
  assert.equal(parseReviewAction(null), null);
});

test("autopilot settings stay inside the database limits", () => {
  const valid = { enabled: true, max_publish_per_run: 12, min_stars: 300 };
  assert.deepEqual(parseAutopilotSettings({ ...valid, id: false }), valid);
  assert.equal(parseAutopilotSettings({ ...valid, max_publish_per_run: 51 }), null);
  assert.equal(parseAutopilotSettings({ ...valid, min_stars: 1.5 }), null);
  assert.equal(parseAutopilotSettings({ ...valid, enabled: "yes" }), null);
});

test("a source link must name the same item as its ID", () => {
  const github = { source_type: "github", source_url: "https://github.com/Acme/App.git", external_id: "acme/app" };
  assert.equal(sourceIdentityMatches(github), true);
  assert.equal(sourceIdentityMatches({ ...github, external_id: "acme/other" }), false);
  assert.equal(sourceIdentityMatches({ ...github, source_url: "https://github.com.evil.test/acme/app" }), false);
  const story = { source_type: "hacker_news", source_url: "https://news.ycombinator.com/item?id=42", external_id: "42" };
  assert.equal(sourceIdentityMatches(story), true);
  assert.equal(sourceIdentityMatches({ ...story, external_id: "43" }), false);
  assert.equal(sourceIdentityMatches({ source_type: "official", source_url: "http://acme.test", external_id: null }), false);
});
