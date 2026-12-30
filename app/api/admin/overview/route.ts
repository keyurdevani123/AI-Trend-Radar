import { adminSupabaseHeaders, getAdminAccess } from "@/lib/server/admin";

export const runtime = "nodejs";

async function readRows(
  config: { url: string; key: string },
  resource: string,
  query: Record<string, string>,
): Promise<unknown[] | Response> {
  const url = new URL(`${config.url}/rest/v1/${resource}`);
  for (const [key, value] of Object.entries(query)) url.searchParams.set(key, value);
  const response = await fetch(url, {
    headers: adminSupabaseHeaders(config),
    cache: "no-store",
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) {
    console.error("Admin overview query failed", { resource, status: response.status });
    return Response.json({ error: "Could not load admin overview data." }, { status: 502 });
  }
  const rows: unknown = await response.json();
  if (!Array.isArray(rows)) {
    console.error("Admin overview returned invalid data", { resource });
    return Response.json({ error: "The database returned invalid overview data." }, { status: 502 });
  }
  return rows;
}

export async function GET(request: Request) {
  const access = getAdminAccess(request);
  if (!access.ok) return access.response;

  const [tools, categories, submissions, candidates, sources, pricing, metrics] = await Promise.all([
    readRows(access.config, "tools", { select: "id,status", limit: "1000" }),
    readRows(access.config, "categories", { select: "id", is_active: "eq.true", limit: "500" }),
    readRows(access.config, "submissions", { select: "id", status: "eq.pending", limit: "1000" }),
    readRows(access.config, "tool_candidates", { select: "id", status: "eq.pending", limit: "1000" }),
    readRows(access.config, "tool_sources", { select: "id,verified_at", limit: "2000" }),
    readRows(access.config, "tool_pricing_facts", { select: "id,valid_until", limit: "2000" }),
    readRows(access.config, "tool_metric_snapshots", { select: "id,captured_at", order: "captured_at.desc", limit: "5000" }),
  ]);
  const error = [tools, categories, submissions, candidates, sources, pricing, metrics]
    .find((result): result is Response => result instanceof Response);
  if (error) return error;

  const toolRows = tools as Record<string, unknown>[];
  const categoryRows = categories as unknown[];
  const submissionRows = submissions as unknown[];
  const candidateRows = candidates as unknown[];
  const sourceRows = sources as Record<string, unknown>[];
  const pricingRows = pricing as Record<string, unknown>[];
  const metricRows = metrics as Record<string, unknown>[];
  const now = Date.now();
  return Response.json({
    tools: {
      total: toolRows.length,
      drafts: toolRows.filter((tool) => tool.status === "draft").length,
      published: toolRows.filter((tool) => tool.status === "published").length,
      disabled: toolRows.filter((tool) => tool.status === "disabled").length,
    },
    categories: categoryRows.length,
    pendingSubmissions: submissionRows.length,
    pendingCandidates: candidateRows.length,
    sources: {
      total: sourceRows.length,
      verified: sourceRows.filter((source) => typeof source.verified_at === "string").length,
      needsReview: sourceRows.filter((source) => source.verified_at === null).length,
    },
    pricing: {
      current: pricingRows.filter((fact) => Date.parse(String(fact.valid_until)) > now).length,
      expired: pricingRows.filter((fact) => Date.parse(String(fact.valid_until)) <= now).length,
    },
    metricSnapshots: metricRows.length,
    latestMetricAt: typeof metricRows[0]?.captured_at === "string" ? metricRows[0].captured_at : null,
  }, { headers: { "Cache-Control": "no-store" } });
}
