import type { PricingModel } from "../catalog.ts";

/** Row shapes the public pages read. Each parser rejects unexpected data instead of rendering it. */

export type RawCategory = {
  id: string;
  slug: string;
  name: string;
  description: string;
  sort_order: number;
};

export type RawTool = {
  id: string;
  slug: string;
  name: string;
  canonical_url: string;
  category_id: string;
  one_liner: string;
  description: string;
  audience: string;
  use_cases: string[];
  limitations: string;
  editorial_checked_at: string | null;
  content_origin: string;
  created_at: string;
};

export type RawSource = {
  id: string;
  tool_id: string;
  source_type: string;
  label: string;
  source_url: string;
  verified_at: string | null;
};

export type RawPricing = {
  tool_id: string;
  source_id: string;
  pricing_model: PricingModel;
  plan_label: string;
  amount: number | string | null;
  currency: string | null;
  billing_period: string | null;
  checked_at: string;
  valid_until: string;
};

export type RawWindow = {
  tool_id: string;
  source_type: string;
  source_url: string;
  repo_pushed_at: string | null;
  latest_value: number;
  latest_at: string;
  baseline_value: number | null;
  baseline_at: string | null;
};

export type RawRepository = {
  tool_id: string;
  language: string | null;
  topics: string[];
  license_spdx: string | null;
  github_created_at: string | null;
};

export type RawDirectory = {
  categories: RawCategory[];
  tools: RawTool[];
  sources: RawSource[];
  pricing: RawPricing[];
  windows: RawWindow[];
  repositories: RawRepository[];
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function stringValue(value: unknown, field: string): string {
  if (typeof value !== "string") throw new Error(`Invalid catalog field: ${field}`);
  return value;
}

function nullableString(value: unknown, field: string): string | null {
  if (value === null || value === undefined) return null;
  return stringValue(value, field);
}

function stringArray(value: unknown, field: string): string[] {
  if (!Array.isArray(value) || value.some((item) => typeof item !== "string")) {
    throw new Error(`Invalid catalog field: ${field}`);
  }
  return value;
}

function numericValue(value: unknown, field: string): number {
  const numeric = typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
  if (!Number.isFinite(numeric) || numeric < 0) throw new Error(`Invalid catalog field: ${field}`);
  return numeric;
}

export function parseRows<T>(value: unknown, parser: (row: Record<string, unknown>) => T, label: string): T[] {
  if (!Array.isArray(value)) throw new Error(`Invalid response for ${label}.`);
  return value.map((row) => {
    if (!isRecord(row)) throw new Error(`Invalid row in ${label}.`);
    return parser(row);
  });
}

export function parseCategory(row: Record<string, unknown>): RawCategory {
  return {
    id: stringValue(row.id, "categories.id"),
    slug: stringValue(row.slug, "categories.slug"),
    name: stringValue(row.name, "categories.name"),
    description: stringValue(row.description, "categories.description"),
    sort_order: numericValue(row.sort_order, "categories.sort_order"),
  };
}

export function parseTool(row: Record<string, unknown>): RawTool {
  return {
    id: stringValue(row.id, "tools.id"),
    slug: stringValue(row.slug, "tools.slug"),
    name: stringValue(row.name, "tools.name"),
    canonical_url: stringValue(row.canonical_url, "tools.canonical_url"),
    category_id: stringValue(row.category_id, "tools.category_id"),
    one_liner: stringValue(row.one_liner, "tools.one_liner"),
    description: stringValue(row.description, "tools.description"),
    audience: stringValue(row.audience, "tools.audience"),
    use_cases: stringArray(row.use_cases, "tools.use_cases"),
    limitations: stringValue(row.limitations, "tools.limitations"),
    editorial_checked_at: nullableString(row.editorial_checked_at, "tools.editorial_checked_at"),
    // Missing until the autopilot migration has been applied; every earlier entry was written by hand.
    content_origin: nullableString(row.content_origin, "tools.content_origin") ?? "editorial",
    created_at: stringValue(row.created_at, "tools.created_at"),
  };
}

export function parseSource(row: Record<string, unknown>): RawSource {
  return {
    id: stringValue(row.id, "tool_sources.id"),
    tool_id: stringValue(row.tool_id, "tool_sources.tool_id"),
    source_type: stringValue(row.source_type, "tool_sources.source_type"),
    label: stringValue(row.label, "tool_sources.label"),
    source_url: stringValue(row.source_url, "tool_sources.source_url"),
    verified_at: nullableString(row.verified_at, "tool_sources.verified_at"),
  };
}

export function parsePricing(row: Record<string, unknown>): RawPricing {
  const model = stringValue(row.pricing_model, "tool_pricing_facts.pricing_model");
  if (!["free", "freemium", "paid", "usage_based", "contact_sales"].includes(model)) {
    throw new Error("Invalid catalog field: tool_pricing_facts.pricing_model");
  }
  const amount = row.amount === null ? null : numericValue(row.amount, "tool_pricing_facts.amount");
  return {
    tool_id: stringValue(row.tool_id, "tool_pricing_facts.tool_id"),
    source_id: stringValue(row.source_id, "tool_pricing_facts.source_id"),
    pricing_model: model as PricingModel,
    plan_label: stringValue(row.plan_label, "tool_pricing_facts.plan_label"),
    amount,
    currency: nullableString(row.currency, "tool_pricing_facts.currency"),
    billing_period: nullableString(row.billing_period, "tool_pricing_facts.billing_period"),
    checked_at: stringValue(row.checked_at, "tool_pricing_facts.checked_at"),
    valid_until: stringValue(row.valid_until, "tool_pricing_facts.valid_until"),
  };
}

export function parseRepository(row: Record<string, unknown>): RawRepository {
  return {
    tool_id: stringValue(row.tool_id, "tool_candidates.tool_id"),
    language: nullableString(row.language, "tool_candidates.language"),
    topics: stringArray(row.topics, "tool_candidates.topics"),
    license_spdx: nullableString(row.license_spdx, "tool_candidates.license_spdx"),
    github_created_at: nullableString(row.github_created_at, "tool_candidates.github_created_at"),
  };
}

export function parseWindow(row: Record<string, unknown>): RawWindow {
  return {
    tool_id: stringValue(row.tool_id, "tool_metric_windows.tool_id"),
    source_type: stringValue(row.source_type, "tool_metric_windows.source_type"),
    source_url: stringValue(row.source_url, "tool_metric_windows.source_url"),
    repo_pushed_at: nullableString(row.repo_pushed_at, "tool_metric_windows.repo_pushed_at"),
    latest_value: numericValue(row.latest_value, "tool_metric_windows.latest_value"),
    latest_at: stringValue(row.latest_at, "tool_metric_windows.latest_at"),
    baseline_value: row.baseline_value === null ? null : numericValue(row.baseline_value, "tool_metric_windows.baseline_value"),
    baseline_at: nullableString(row.baseline_at, "tool_metric_windows.baseline_at"),
  };
}
