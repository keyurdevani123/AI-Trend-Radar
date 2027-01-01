import type { PricingModel } from "../catalog";

const TOOL_SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const PRICING_MODELS: PricingModel[] = ["free", "freemium", "paid", "usage_based", "contact_sales"];
const BILLING_PERIODS = ["month", "year", "usage", "one_time"] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export type CatalogToolInput = {
  name: string;
  slug: string;
  canonical_url: string;
  category_id: string;
  one_liner: string;
  description: string;
  audience: string;
  use_cases: string[];
  limitations: string;
  status: "draft" | "published" | "disabled";
};

export function parseCatalogToolInput(value: unknown): CatalogToolInput | null {
  if (!isRecord(value)) return null;
  const { name, slug, canonical_url, category_id, one_liner, description, audience, use_cases, limitations, status } = value;
  if (
    typeof name !== "string" || !name.trim() || name.trim().length > 120 ||
    typeof slug !== "string" || !TOOL_SLUG.test(slug) || slug.length > 120 ||
    typeof canonical_url !== "string" || canonical_url.length > 500 ||
    typeof category_id !== "string" ||
    typeof one_liner !== "string" || !one_liner.trim() || one_liner.trim().length > 240 ||
    typeof description !== "string" || !description.trim() || description.trim().length > 3000 ||
    typeof audience !== "string" || audience.length > 500 ||
    !Array.isArray(use_cases) || use_cases.length > 20 ||
    use_cases.some((item) => typeof item !== "string" || !item.trim() || item.length > 200) ||
    typeof limitations !== "string" || limitations.length > 1000 ||
    (status !== "draft" && status !== "published" && status !== "disabled")
  ) return null;

  let canonicalUrl: URL;
  try {
    canonicalUrl = new URL(canonical_url);
  } catch {
    return null;
  }
  if (canonicalUrl.protocol !== "https:" || canonicalUrl.username || canonicalUrl.password) return null;

  return {
    name: name.trim(),
    slug,
    canonical_url: canonicalUrl.href,
    category_id,
    one_liner: one_liner.trim(),
    description: description.trim(),
    audience: audience.trim(),
    use_cases: use_cases.map((item) => item.trim()),
    limitations: limitations.trim(),
    status,
  };
}

export type SourceInput = {
  tool_id: string;
  source_type: "official" | "github" | "hacker_news" | "product_hunt" | "hugging_face" | "openrouter";
  label: string;
  source_url: string;
  external_id: string | null;
};

const SOURCE_TYPES: SourceInput["source_type"][] = [
  "official", "github", "hacker_news", "product_hunt", "hugging_face", "openrouter",
];

export function parseSourceInput(value: unknown): SourceInput | null {
  if (!isRecord(value)) return null;
  const { tool_id, source_type, label, source_url, external_id } = value;
  if (
    typeof tool_id !== "string" ||
    typeof source_type !== "string" || !SOURCE_TYPES.includes(source_type as SourceInput["source_type"]) ||
    typeof label !== "string" || !label.trim() || label.trim().length > 120 ||
    typeof source_url !== "string" || source_url.length > 1000 ||
    (external_id !== null && external_id !== undefined && (typeof external_id !== "string" || external_id.length > 300))
  ) return null;

  let sourceUrl: URL;
  try {
    sourceUrl = new URL(source_url);
  } catch {
    return null;
  }
  if (sourceUrl.protocol !== "https:" || sourceUrl.username || sourceUrl.password) return null;
  const id = typeof external_id === "string" ? external_id.trim() || null : null;
  if (source_type === "github" && (!id || !/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(id))) return null;
  if (source_type === "hacker_news" && (!id || !/^\d+$/.test(id))) return null;

  return {
    tool_id,
    source_type: source_type as SourceInput["source_type"],
    label: label.trim(),
    source_url: sourceUrl.href,
    external_id: id,
  };
}

export type PricingInput = {
  tool_id: string;
  source_id: string;
  pricing_model: PricingModel;
  plan_label: string;
  amount: number | null;
  currency: string | null;
  billing_period: (typeof BILLING_PERIODS)[number] | null;
  valid_until: string;
};

export function parsePricingInput(value: unknown): PricingInput | null {
  if (!isRecord(value)) return null;
  const { tool_id, source_id, pricing_model, plan_label, amount, currency, billing_period, valid_until } = value;
  if (
    typeof tool_id !== "string" || typeof source_id !== "string" ||
    typeof pricing_model !== "string" || !PRICING_MODELS.includes(pricing_model as PricingModel) ||
    typeof plan_label !== "string" || !plan_label.trim() || plan_label.trim().length > 120 ||
    !(amount === null || (typeof amount === "number" && Number.isFinite(amount) && amount >= 0)) ||
    !(currency === null || (typeof currency === "string" && /^[A-Z]{3}$/.test(currency))) ||
    !(billing_period === null || (typeof billing_period === "string" && BILLING_PERIODS.includes(billing_period as (typeof BILLING_PERIODS)[number]))) ||
    typeof valid_until !== "string" ||
    ((amount === null) !== (currency === null))
  ) return null;
  const validUntil = Date.parse(valid_until);
  if (!Number.isFinite(validUntil)) return null;
  return {
    tool_id,
    source_id,
    pricing_model: pricing_model as PricingModel,
    plan_label: plan_label.trim(),
    amount,
    currency,
    billing_period: billing_period as PricingInput["billing_period"],
    valid_until: new Date(validUntil).toISOString(),
  };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export type ReviewAction =
  | { kind: "candidate" | "submission"; id: string; action: "publish" | "dismiss" }
  | { kind: "tool"; id: string; action: "unpublish" };

export function parseReviewAction(value: unknown): ReviewAction | null {
  if (!isRecord(value)) return null;
  const { kind, id, action } = value;
  if (typeof id !== "string" || !UUID.test(id)) return null;
  if (kind === "tool") return action === "unpublish" ? { kind, id, action } : null;
  if ((kind === "candidate" || kind === "submission") && (action === "publish" || action === "dismiss")) return { kind, id, action };
  return null;
}

export type AutopilotSettings = { enabled: boolean; max_publish_per_run: number; min_stars: number };

/** Mirrors the database limits so mistakes get a clear message instead of a database error. */
export function parseAutopilotSettings(value: unknown): AutopilotSettings | null {
  if (!isRecord(value)) return null;
  const { enabled, max_publish_per_run, min_stars } = value;
  const within = (number: unknown, maximum: number): number is number =>
    Number.isInteger(number) && Number(number) >= 0 && Number(number) <= maximum;
  if (typeof enabled !== "boolean" || !within(max_publish_per_run, 50) || !within(min_stars, 1_000_000)) return null;
  return { enabled, max_publish_per_run, min_stars };
}

/** A GitHub or Hacker News link must name the same item as its ID, because metrics are read by ID. */
export function sourceIdentityMatches(row: Record<string, unknown>) {
  if (typeof row.source_url !== "string" || typeof row.source_type !== "string") return false;
  let url: URL;
  try {
    url = new URL(row.source_url);
  } catch {
    return false;
  }
  if (row.source_type === "github") {
    if (typeof row.external_id !== "string" || !/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(row.external_id)) return false;
    const path = url.pathname.split("/").filter(Boolean);
    if (path.length !== 2) return false;
    const [owner, repository] = row.external_id.split("/");
    return url.hostname === "github.com" &&
      path[0].toLocaleLowerCase() === owner.toLocaleLowerCase() &&
      path[1].replace(/\.git$/, "").toLocaleLowerCase() === repository.toLocaleLowerCase();
  }
  if (row.source_type === "hacker_news") {
    return typeof row.external_id === "string" && /^\d+$/.test(row.external_id) &&
      url.hostname === "news.ycombinator.com" &&
      url.pathname === "/item" &&
      url.searchParams.get("id") === row.external_id;
  }
  return url.protocol === "https:";
}
