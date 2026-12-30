import assert from "node:assert/strict";
import test from "node:test";
import {
  parseCatalogToolInput,
  parsePricingInput,
  parseSourceInput,
} from "../lib/server/admin-validation.ts";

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
