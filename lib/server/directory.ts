import {
  categories as seedCategoryNames,
  tools as seedTools,
  type PricingModel,
  type ReviewedBy,
  type Signals,
  type Tool,
} from "../catalog.ts";

export type DirectoryCategory = {
  slug: string;
  name: string;
  description: string;
  toolCount: number;
};

export type DirectoryResult =
  | {
      status: "ready";
      mode: "database" | "sample";
      tools: Tool[];
      categories: DirectoryCategory[];
      /** When repository activity was last measured. */
      measuredAt: string | null;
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
  content_origin: string;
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

type RawWindow = {
  tool_id: string;
  source_type: string;
  source_url: string;
  repo_pushed_at: string | null;
  latest_value: number;
  latest_at: string;
  baseline_value: number | null;
  baseline_at: string | null;
};

type RawDirectory = {
  categories: RawCategory[];
  tools: RawTool[];
  sources: RawSource[];
  pricing: RawPricing[];
  windows: RawWindow[];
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
    // Missing until the autopilot migration has been applied; every earlier entry was written by hand.
    content_origin: nullableString(row.content_origin, "tools.content_origin") ?? "editorial",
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

function parseWindow(row: Record<string, unknown>): RawWindow {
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

function signalsFrom(window: RawWindow | undefined): Signals | null {
  if (!window) return null;
  const hasBaseline = window.baseline_value !== null && window.baseline_at !== null;
  return {
    stars: window.latest_value,
    starsGained: hasBaseline ? window.latest_value - window.baseline_value! : null,
    gainedOverDays: hasBaseline
      ? Math.round((Date.parse(window.latest_at) - Date.parse(window.baseline_at!)) / 86_400_000)
      : null,
    measuredAt: window.latest_at,
    repoUpdatedAt: window.repo_pushed_at,
    repositoryUrl: window.source_url,
  };
}

function reviewedBy(row: RawTool): ReviewedBy {
  if (row.content_origin === "editorial") return "editor";
  if (row.editorial_checked_at) return "approved";
  return row.content_origin === "template" ? "template" : "ai";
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

  const windowFor = (toolId: string, sourceType: string) =>
    raw.windows.find((window) => window.tool_id === toolId && window.source_type === sourceType);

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
    const discussion = windowFor(row.id, "hacker_news");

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
      reviewedBy: reviewedBy(row),
      signals: signalsFrom(windowFor(row.id, "github")),
      hackerNews: discussion ? { points: discussion.latest_value, url: discussion.source_url } : null,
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

  return {
    status: "ready",
    mode: "database",
    tools: publishedTools,
    categories: publishedCategories,
    measuredAt: raw.windows.map((window) => window.latest_at).sort().at(-1) ?? null,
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
    measuredAt: null,
    verifiedSourceCount: 0,
  };
}

/** Admin changes clear this tag; otherwise pages refresh every half hour, well ahead of the 12-hour data cycle. */
export const DIRECTORY_TAG = "directory";
const REVALIDATE_SECONDS = 1800;
const PAGE = 1000;

class MissingSchemaError extends Error {}

/** Supabase returns at most 1,000 rows per response, so longer tables are read page by page. */
async function readRows(baseUrl: string, key: string, resource: string, params: Record<string, string>): Promise<unknown[]> {
  const rows: unknown[] = [];
  for (;;) {
    const url = new URL(`${baseUrl}/rest/v1/${resource}`);
    for (const [name, value] of Object.entries(params)) url.searchParams.set(name, value);
    url.searchParams.set("limit", String(PAGE));
    url.searchParams.set("offset", String(rows.length));
    const response = await fetch(url, {
      headers: { apikey: key, Authorization: `Bearer ${key}` },
      next: { revalidate: REVALIDATE_SECONDS, tags: [DIRECTORY_TAG] },
      signal: AbortSignal.timeout(8000),
    });
    if (response.status === 404 || response.status === 400) throw new MissingSchemaError(resource);
    if (!response.ok) {
      console.error("Directory query failed", { resource, status: response.status });
      throw new Error("The directory database could not be read.");
    }
    const page: unknown = await response.json();
    if (!Array.isArray(page)) throw new Error(`The directory database returned invalid ${resource} data.`);
    rows.push(...page);
    if (page.length < PAGE) return rows;
  }
}

const TOOL_COLUMNS = "id,slug,name,canonical_url,category_id,one_liner,description,audience,use_cases,limitations,editorial_checked_at,created_at";

async function loadDirectory(baseUrl: string, key: string): Promise<DirectoryResult> {
  const read = (resource: string, params: Record<string, string>) => readRows(baseUrl, key, resource, params);
  /** The site keeps working on the earlier schema, so deploying before migrating is safe. */
  const beforeMigration = <T,>(fallback: () => T | Promise<T>) => (error: unknown) => {
    if (!(error instanceof MissingSchemaError)) throw error;
    return fallback();
  };
  const publishedTools = (columns: string) =>
    read("tools", { select: columns, status: "eq.published", order: "created_at.desc,id.asc" });
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);

  const [categories, tools, sources, pricing, windows] = await Promise.all([
    read("categories", {
      select: "id,slug,name,description,sort_order",
      is_active: "eq.true",
      order: "sort_order.asc,id.asc",
    }),
    publishedTools(`${TOOL_COLUMNS},content_origin`).catch(beforeMigration(() => publishedTools(TOOL_COLUMNS))),
    read("tool_sources", {
      select: "id,tool_id,source_type,label,source_url,verified_at,tools!inner(status)",
      "tools.status": "eq.published",
      order: "created_at.desc,id.asc",
    }),
    read("tool_pricing_facts", {
      select: "tool_id,source_id,pricing_model,plan_label,amount,currency,billing_period,checked_at,valid_until",
      valid_until: `gt.${today.toISOString()}`,
      order: "checked_at.desc,id.asc",
    }),
    read("tool_metric_windows", {
      select: "tool_id,source_type,source_url,repo_pushed_at,latest_value,latest_at,baseline_value,baseline_at",
      order: "source_id.asc",
    }).catch(beforeMigration((): unknown[] => [])),
  ]);
  return mapDatabaseDirectory({
    categories: parseRows(categories, parseCategory, "categories"),
    tools: parseRows(tools, parseTool, "tools"),
    sources: parseRows(sources, parseSource, "sources"),
    pricing: parseRows(pricing, parsePricing, "pricing facts"),
    windows: parseRows(windows, parseWindow, "metric windows"),
  });
}

export async function getDirectory(): Promise<DirectoryResult> {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url && !key) {
    return process.env.NODE_ENV === "development"
      ? sampleDirectory()
      : { status: "error", message: "The live catalog database is not configured." };
  }
  if (!url || !key) return { status: "error", message: "The catalog database is missing server credentials." };

  try {
    return await loadDirectory(url.replace(/\/$/, ""), key);
  } catch (error) {
    console.error("Directory database unavailable", {
      message: error instanceof Error ? error.message : "Unknown database error",
    });
    // In production, failing the refresh makes Next.js keep serving the last good page.
    // Returning an error page here would replace that good page in the cache.
    if (process.env.NODE_ENV === "production") throw error;
    return { status: "error", message: "The live directory is temporarily unavailable. Please try again shortly." };
  }
}
