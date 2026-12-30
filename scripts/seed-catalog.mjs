import { createRequire } from "node:module";
import { categories, tools } from "../lib/catalog.ts";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { loadEnvConfig } = require("@next/env");
loadEnvConfig(process.cwd());

async function upsertResource({
  baseUrl,
  key,
  resource,
  conflict,
  rows,
  fetchImpl,
  preserveExisting = false,
}) {
  if (rows.length === 0) return [];
  const url = new URL(`${baseUrl}/rest/v1/${resource}`);
  url.searchParams.set("on_conflict", conflict);
  url.searchParams.set("select", "*");

  const response = await fetchImpl(url, {
    method: "POST",
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
      Prefer: `${preserveExisting ? "resolution=ignore-duplicates" : "resolution=merge-duplicates"},return=representation`,
    },
    body: JSON.stringify(rows),
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) {
    console.error(`Catalog seed failed for ${resource}`, { status: response.status });
    throw new Error(`Could not seed ${resource}. Check the migration and database permissions.`);
  }
  const result = await response.json();
  if (!Array.isArray(result)) throw new Error(`Database returned invalid ${resource} seed results.`);
  return result;
}

function slugify(value) {
  return value.toLocaleLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
}

export async function seedCatalog({
  supabaseUrl = process.env.SUPABASE_URL,
  serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY,
  fetchImpl = fetch,
} = {}) {
  if (!supabaseUrl || !serviceKey) {
    throw new Error("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required to seed the catalog.");
  }
  const baseUrl = supabaseUrl.replace(/\/$/, "");

  const categoryRows = categories.map((name, index) => ({
    slug: slugify(name),
    name,
    description: `AI products that support ${name.toLocaleLowerCase()} tasks.`,
    sort_order: index,
    is_active: true,
  }));
  const savedCategories = await upsertResource({
    baseUrl,
    key: serviceKey,
    resource: "categories",
    conflict: "slug",
    rows: categoryRows,
    fetchImpl,
  });
  const categoryIds = new Map(savedCategories.map((row) => [row.slug, row.id]));
  const categorySlugByName = new Map(categoryRows.map((row) => [row.name, row.slug]));

  const toolRows = tools.map((tool) => {
    const categorySlug = categorySlugByName.get(tool.category);
    const categoryId = categorySlug ? categoryIds.get(categorySlug) : undefined;
    if (!categoryId) throw new Error(`Database did not return category "${tool.category}".`);
    return {
      slug: tool.slug,
      name: tool.name,
      canonical_url: tool.officialUrl,
      category_id: categoryId,
      one_liner: tool.oneLiner,
      description: tool.description,
      audience: tool.audience,
      use_cases: tool.useCases,
      limitations: tool.limitations,
    };
  });
  const savedTools = await upsertResource({
    baseUrl,
    key: serviceKey,
    resource: "tools",
    conflict: "slug",
    rows: toolRows,
    fetchImpl,
  });
  const toolIds = new Map(savedTools.map((row) => [row.slug, row.id]));

  const sourceRows = tools.flatMap((tool) => {
    const toolId = toolIds.get(tool.slug);
    if (!toolId) throw new Error(`Database did not return tool "${tool.slug}".`);
    return tool.sources.map((source) => ({
      tool_id: toolId,
      source_type: "official",
      label: source.label,
      source_url: source.url,
    }));
  });
  const savedSources = await upsertResource({
    baseUrl,
    key: serviceKey,
    resource: "tool_sources",
    conflict: "tool_id,source_type,source_url",
    rows: sourceRows,
    fetchImpl,
    preserveExisting: true,
  });

  console.log(
    `Upserted ${savedTools.length} tool records and ${savedCategories.length} categories; inserted ${savedSources.length} new official source links. New tools remain drafts and verification/pricing facts are not asserted.`,
  );
  return {
    tools: savedTools.length,
    categories: savedCategories.length,
    sources: savedSources.length,
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  seedCatalog().catch((error) => {
    console.error(error instanceof Error ? error.message : "Catalog seeding failed.");
    process.exitCode = 1;
  });
}
