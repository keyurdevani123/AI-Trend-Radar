import {
  categories as seedCategoryNames,
  tools as seedTools,
  type PricingModel,
  type Tool,
} from "../catalog.ts";
import { calculateTrends, type MetricSnapshot, type TrendResult } from "../trends.ts";

export type DirectoryCategory = {
  slug: string;
  name: string;
  description: string;
  toolCount: number;
};

export type DirectorySnapshot = MetricSnapshot & {
  metricKey: string;
  sourceLabel: string;
  sourceUrl: string;
  capturedAt: string;
};

export type DirectoryResult =
  | {
      status: "ready";
      mode: "database" | "sample";
      tools: Tool[];
      categories: DirectoryCategory[];
      snapshots: DirectorySnapshot[];
      latestSnapshotAt: string | null;
      verifiedSourceCount: number;
    }
  | {
      status: "error";
      message: string;
    };

type RawCategory = {
  id: string;
  slug: string;
  name: string;
  description: string;
  sort_order: number;
};

type RawTool = {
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
  created_at: string;
};

type RawSource = {
  id: string;
  tool_id: string;
  source_type: string;
  label: string;
  source_url: string;
  verified_at: string | null;
};

type RawPricing = {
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

type RawMetric = {
  tool_id: string;
  source_id: string;
  metric_key: string;
  metric_value: number | string;
  captured_at: string;
};

type RawDirectory = {
  categories: RawCategory[];
  tools: RawTool[];
  sources: RawSource[];
  pricing: RawPricing[];
  metrics: RawMetric[];
};

const METRIC_SOURCE_NAMES: Record<string, string> = {
  stars: "GitHub stars",
  forks: "GitHub forks",
  hn_points: "Hacker News points",
  hn_comments: "Hacker News comments",
  product_hunt_votes: "Product Hunt votes",
  downloads: "Downloads",
  model_downloads: "Model downloads",
};

const EXPECTED_METRIC_SOURCE: Record<string, string> = {
  stars: "github",
  forks: "github",
  hn_points: "hacker_news",
  hn_comments: "hacker_news",
  product_hunt_votes: "product_hunt",
  downloads: "hugging_face",
  model_downloads: "hugging_face",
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

function parseRows<T>(value: unknown, parser: (row: Record<string, unknown>) => T, label: string): T[] {
  if (!Array.isArray(value)) throw new Error(`Invalid response for ${label}.`);
  return value.map((row) => {
    if (!isRecord(row)) throw new Error(`Invalid row in ${label}.`);
    return parser(row);
  });
}

function parseCategory(row: Record<string, unknown>): RawCategory {
  return {
    id: stringValue(row.id, "categories.id"),
    slug: stringValue(row.slug, "categories.slug"),
    name: stringValue(row.name, "categories.name"),
    description: stringValue(row.description, "categories.description"),
    sort_order: numericValue(row.sort_order, "categories.sort_order"),
  };
}

function parseTool(row: Record<string, unknown>): RawTool {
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
    created_at: stringValue(row.created_at, "tools.created_at"),
  };
}

function parseSource(row: Record<string, unknown>): RawSource {
  return {
    id: stringValue(row.id, "tool_sources.id"),
    tool_id: stringValue(row.tool_id, "tool_sources.tool_id"),
    source_type: stringValue(row.source_type, "tool_sources.source_type"),
    label: stringValue(row.label, "tool_sources.label"),
    source_url: stringValue(row.source_url, "tool_sources.source_url"),
    verified_at: nullableString(row.verified_at, "tool_sources.verified_at"),
  };
}

function parsePricing(row: Record<string, unknown>): RawPricing {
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

function parseMetric(row: Record<string, unknown>): RawMetric {
  return {
    tool_id: stringValue(row.tool_id, "tool_metric_snapshots.tool_id"),
    source_id: stringValue(row.source_id, "tool_metric_snapshots.source_id"),
    metric_key: stringValue(row.metric_key, "tool_metric_snapshots.metric_key"),
    metric_value: numericValue(row.metric_value, "tool_metric_snapshots.metric_value"),
    captured_at: stringValue(row.captured_at, "tool_metric_snapshots.captured_at"),
  };
}

export function mapDatabaseDirectory(raw: RawDirectory, now = new Date()): DirectoryResult {
  const categoriesById = new Map(raw.categories.map((category) => [category.id, category]));
  const sourcesByTool = new Map<string, RawSource[]>();
  for (const source of raw.sources) {
    const sources = sourcesByTool.get(source.tool_id) ?? [];
    sources.push(source);
    sourcesByTool.set(source.tool_id, sources);
  }

  const validPricingByTool = new Map<string, RawPricing>();
  for (const fact of raw.pricing) {
    if (Date.parse(fact.valid_until) <= now.getTime()) continue;
    const evidence = sourcesByTool.get(fact.tool_id)?.find((source) => source.id === fact.source_id);
    if (!evidence || evidence.source_type !== "official" || !evidence.verified_at) continue;
    const existing = validPricingByTool.get(fact.tool_id);
    if (!existing || Date.parse(fact.checked_at) > Date.parse(existing.checked_at)) {
      validPricingByTool.set(fact.tool_id, fact);
    }
  }

  const publishedTools = raw.tools.map((row): Tool => {
    const category = categoriesById.get(row.category_id);
    if (!category) throw new Error(`Published tool ${row.slug} references a missing category.`);
    const toolSources = sourcesByTool.get(row.id) ?? [];
    const pricing = validPricingByTool.get(row.id);
    const pricingSource = pricing
      ? toolSources.find((source) => source.id === pricing.source_id)
      : undefined;
    if (pricing && !pricingSource) {
      throw new Error(`Current pricing for ${row.slug} references a missing source.`);
    }
    const verificationDates = [
      row.editorial_checked_at,
      ...toolSources.map((source) => source.verified_at),
      pricing?.checked_at ?? null,
    ].filter((value): value is string => value !== null);

    return {
      id: row.id,
      slug: row.slug,
      name: row.name,
      category: category.name,
      oneLiner: row.one_liner,
      description: row.description,
      audience: row.audience,
      useCases: row.use_cases,
      limitations: row.limitations,
      officialUrl: row.canonical_url,
      sources: toolSources.map((source) => ({
        label: source.label,
        url: source.source_url,
        verifiedAt: source.verified_at,
      })),
      pricing: pricing && pricingSource
        ? {
            model: pricing.pricing_model,
            label: pricing.plan_label,
            amount: pricing.amount === null ? null : Number(pricing.amount),
            currency: pricing.currency,
            period: pricing.billing_period,
            checkedAt: pricing.checked_at,
            validUntil: pricing.valid_until,
            sourceUrl: pricingSource.source_url,
          }
        : null,
      lastVerifiedAt: verificationDates.sort().at(-1) ?? null,
      addedAt: row.created_at,
    };
  });

  const publishedToolIds = new Set(raw.tools.map((tool) => tool.id));
  const publishedCategories = raw.categories
    .map((category) => ({
      slug: category.slug,
      name: category.name,
      description: category.description,
      toolCount: publishedTools.filter((tool) => tool.category === category.name).length,
      sortOrder: category.sort_order,
    }))
    .filter((category) => category.toolCount > 0)
    .sort((left, right) => left.sortOrder - right.sortOrder)
    .map(({ sortOrder: _sortOrder, ...category }) => category);

  const sourceById = new Map(raw.sources.map((source) => [source.id, source]));
  const nameById = new Map(raw.tools.map((tool) => [tool.id, tool.name]));
  const categoryByToolId = new Map(
    raw.tools.map((tool) => [
      tool.id,
      categoriesById.get(tool.category_id)?.name ?? "",
    ]),
  );
  const snapshots = raw.metrics
    .filter((metric) => publishedToolIds.has(metric.tool_id))
    .filter((metric) => sourceById.get(metric.source_id)?.verified_at !== null)
    .map((metric): DirectorySnapshot => {
      const source = sourceById.get(metric.source_id);
      const sourceName = METRIC_SOURCE_NAMES[metric.metric_key];
      if (
        !source ||
        source.tool_id !== metric.tool_id ||
        !source.verified_at ||
        !sourceName ||
        EXPECTED_METRIC_SOURCE[metric.metric_key] !== source.source_type
      ) {
        throw new Error("Metric snapshot references an incompatible source or metric.");
      }
      return {
        toolId: metric.tool_id,
        toolName: nameById.get(metric.tool_id) ?? "",
        source: `${source.source_type}:${metric.metric_key}`,
        sourceLabel: `${source.label} · ${sourceName}`,
        category: categoryByToolId.get(metric.tool_id) ?? "",
        capturedAt: metric.captured_at,
        metricKey: metric.metric_key,
        sourceUrl: source.source_url,
        value: Number(metric.metric_value),
      };
    });

  return {
    status: "ready",
    mode: "database",
    tools: publishedTools,
    categories: publishedCategories,
    snapshots,
    latestSnapshotAt: snapshots.map((snapshot) => snapshot.capturedAt).sort().at(-1) ?? null,
    verifiedSourceCount: raw.sources.filter((source) =>
      publishedToolIds.has(source.tool_id) && source.verified_at !== null,
    ).length,
  };
}

function sampleDirectory(): DirectoryResult {
  const counts = new Map<string, number>();
  for (const tool of seedTools) counts.set(tool.category, (counts.get(tool.category) ?? 0) + 1);
  const categories = seedCategoryNames.map((name) => ({
    name,
    slug: name.toLocaleLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, ""),
    description: "",
    toolCount: counts.get(name) ?? 0,
  }));
  return {
    status: "ready",
    mode: "sample",
    tools: seedTools,
    categories,
    snapshots: [],
    latestSnapshotAt: null,
    verifiedSourceCount: 0,
  };
}

function queryUrl(baseUrl: string, resource: string, params: Record<string, string>): URL {
  const url = new URL(`${baseUrl}/rest/v1/${resource}`);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  return url;
}

async function readRows(baseUrl: string, key: string, url: URL, label: string): Promise<unknown[]> {
  const response = await fetch(url, {
    headers: { apikey: key, Authorization: `Bearer ${key}` },
    next: { revalidate: 300 },
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) {
    console.error("Directory query failed", { label, status: response.status });
    throw new Error("The directory database could not be read.");
  }
  const payload: unknown = await response.json();
  if (!Array.isArray(payload)) throw new Error(`The directory database returned invalid ${label} data.`);
  return payload;
}

export async function getDirectory(): Promise<DirectoryResult> {
  const rawUrl = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!rawUrl && !key) {
    return process.env.NODE_ENV === "development"
      ? sampleDirectory()
      : { status: "error", message: "The live catalog database is not configured." };
  }
  if (!rawUrl || !key) {
    return { status: "error", message: "The catalog database is missing server credentials." };
  }

  try {
    const baseUrl = rawUrl.replace(/\/$/, "");
    const capturedSinceDate = new Date();
    capturedSinceDate.setUTCDate(capturedSinceDate.getUTCDate() - 9);
    capturedSinceDate.setUTCHours(0, 0, 0, 0);
    const capturedSince = capturedSinceDate.toISOString();
    const pricingCheckedAfter = new Date();
    pricingCheckedAfter.setUTCHours(0, 0, 0, 0);
    const [categories, tools, sources, pricing, metrics] = await Promise.all([
      readRows(baseUrl, key, queryUrl(baseUrl, "categories", {
        select: "id,slug,name,description,sort_order",
        is_active: "eq.true",
        order: "sort_order.asc",
        limit: "500",
      }), "categories"),
      readRows(baseUrl, key, queryUrl(baseUrl, "tools", {
        select: "id,slug,name,canonical_url,category_id,one_liner,description,audience,use_cases,limitations,editorial_checked_at,created_at",
        status: "eq.published",
        order: "created_at.desc",
        limit: "1000",
      }), "tools"),
      readRows(baseUrl, key, queryUrl(baseUrl, "tool_sources", {
        select: "id,tool_id,source_type,label,source_url,verified_at",
        order: "created_at.desc",
        limit: "2000",
      }), "sources"),
      readRows(baseUrl, key, queryUrl(baseUrl, "tool_pricing_facts", {
        select: "tool_id,source_id,pricing_model,plan_label,amount,currency,billing_period,checked_at,valid_until",
        valid_until: `gt.${pricingCheckedAfter.toISOString()}`,
        order: "checked_at.desc",
        limit: "1000",
      }), "pricing facts"),
      readRows(baseUrl, key, queryUrl(baseUrl, "tool_metric_snapshots", {
        select: "tool_id,source_id,metric_key,metric_value,captured_at",
        captured_at: `gte.${capturedSince}`,
        order: "captured_at.desc",
        limit: "5000",
      }), "metric snapshots"),
    ]);

    const mapped = mapDatabaseDirectory({
      categories: parseRows(categories, parseCategory, "categories"),
      tools: parseRows(tools, parseTool, "tools"),
      sources: parseRows(sources, parseSource, "sources"),
      pricing: parseRows(pricing, parsePricing, "pricing facts"),
      metrics: parseRows(metrics, parseMetric, "metric snapshots"),
    });
    return mapped;
  } catch (error) {
    console.error("Directory database unavailable", {
      message: error instanceof Error ? error.message : "Unknown database error",
    });
    return {
      status: "error",
      message: "The live directory is temporarily unavailable. Please try again shortly.",
    };
  }
}

export function trendLists(
  directory: Extract<DirectoryResult, { status: "ready" }>,
): { popular: TrendResult[]; rising: TrendResult[] } {
  return calculateTrends(directory.snapshots, new Date());
}
