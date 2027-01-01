import {
  categories as seedCategoryNames,
  tools as seedTools,
  type ReviewedBy,
  type Signals,
  type Tool,
} from "../catalog.ts";
import { openSourceLicense } from "../../pipeline/config.ts";
import {
  parseCategory,
  parsePricing,
  parseRepository,
  parseRows,
  parseSource,
  parseTool,
  parseWindow,
  type RawDirectory,
  type RawPricing,
  type RawSource,
  type RawTool,
  type RawWindow,
} from "./directory-rows.ts";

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

  const windows = new Map<string, RawWindow>();
  for (const window of raw.windows) {
    const key = `${window.source_type}:${window.tool_id}`;
    if (!windows.has(key)) windows.set(key, window);
  }
  const repositories = new Map(raw.repositories.map((row) => [row.tool_id, row]));
  const windowFor = (toolId: string, sourceType: string) => windows.get(`${sourceType}:${toolId}`);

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
    const repository = repositories.get(row.id);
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
      repo: repository
        ? {
            language: repository.language,
            license: openSourceLicense(repository.license_spdx),
            topics: repository.topics,
            createdAt: repository.github_created_at,
          }
        : null,
      hackerNews: discussion ? { points: discussion.latest_value, url: discussion.source_url } : null,
    };
  });

  const publishedToolIds = new Set(raw.tools.map((tool) => tool.id));
  const toolCounts = new Map<string, number>();
  for (const tool of raw.tools) toolCounts.set(tool.category_id, (toolCounts.get(tool.category_id) ?? 0) + 1);
  const publishedCategories = raw.categories
    .map((category) => ({
      slug: category.slug,
      name: category.name,
      description: category.description,
      toolCount: toolCounts.get(category.id) ?? 0,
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

  const [categories, tools, sources, pricing, windows, repositories] = await Promise.all([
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
    read("tool_candidates", {
      select: "tool_id,language,topics,license_spdx,github_created_at",
      status: "eq.published",
      tool_id: "not.is.null",
      order: "id.asc",
    }).catch(beforeMigration((): unknown[] => [])),
  ]);
  return mapDatabaseDirectory({
    categories: parseRows(categories, parseCategory, "categories"),
    tools: parseRows(tools, parseTool, "tools"),
    sources: parseRows(sources, parseSource, "sources"),
    pricing: parseRows(pricing, parsePricing, "pricing facts"),
    windows: parseRows(windows, parseWindow, "metric windows"),
    repositories: parseRows(repositories, parseRepository, "repositories"),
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
