import { revalidateTag } from "next/cache";
import { adminSupabaseHeaders, getAdminAccess, isUuid } from "@/lib/server/admin";
import { parseCatalogToolInput } from "@/lib/server/admin-validation";
import { DIRECTORY_TAG } from "@/lib/server/directory";

export const runtime = "nodejs";

const PAGE = 1000;

/** Supabase returns at most 1,000 rows per response. A `limit` in the query reads just that many. */
async function readRows(config: { url: string; key: string }, resource: string, query: Record<string, string>) {
  const rows: unknown[] = [];
  for (;;) {
    const url = new URL(`${config.url}/rest/v1/${resource}`);
    for (const [key, value] of Object.entries({ limit: String(PAGE), offset: String(rows.length), ...query })) url.searchParams.set(key, value);
    const response = await fetch(url, {
      headers: adminSupabaseHeaders(config),
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
    const page: unknown = response.ok ? await response.json() : null;
    if (!Array.isArray(page)) {
      console.error("Admin catalog query failed", { resource, status: response.status });
      return { response: Response.json({ error: "Could not load catalog administration data." }, { status: 502 }) };
    }
    rows.push(...page);
    if (query.limit || page.length < PAGE) return { rows };
  }
}

async function hasVerifiedOfficialSource(config: { url: string; key: string }, toolId: string) {
  const result = await readRows(config, "tool_sources", {
    select: "id",
    tool_id: `eq.${toolId}`,
    source_type: "eq.official",
    verified_at: "not.is.null",
    limit: "1",
  });
  if (result.response) return { response: result.response };
  return { verified: result.rows.length > 0 };
}

async function parseBody(request: Request) {
  try {
    return { body: await request.json() as unknown };
  } catch {
    return { response: Response.json({ error: "Please submit valid tool data." }, { status: 400 }) };
  }
}

export async function GET(request: Request) {
  const access = getAdminAccess(request);
  if (!access.ok) return access.response;

  const [tools, categories, sources, pricing] = await Promise.all([
    readRows(access.config, "tools", {
      select: "id,slug,name,canonical_url,category_id,one_liner,description,audience,use_cases,limitations,status,editorial_checked_at,created_at,updated_at,categories(id,name,slug)",
      order: "name.asc,id.asc",
    }),
    readRows(access.config, "categories", {
      select: "id,slug,name,description,is_active,sort_order",
      is_active: "eq.true",
      order: "sort_order.asc,id.asc",
    }),
    readRows(access.config, "tool_sources", {
      select: "id,tool_id,source_type,label,source_url,external_id,verified_at,created_at",
      order: "created_at.desc,id.asc",
    }),
    readRows(access.config, "tool_pricing_facts", {
      select: "id,tool_id,source_id,pricing_model,plan_label,amount,currency,billing_period,checked_at,valid_until",
      order: "checked_at.desc,id.asc",
    }),
  ]);
  const failure = [tools, categories, sources, pricing].find(
    (result): result is { response: Response } => "response" in result,
  );
  if (failure) return failure.response;
  return Response.json({
    tools: tools.rows,
    categories: categories.rows,
    sources: sources.rows,
    pricing: pricing.rows,
  }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  const access = getAdminAccess(request);
  if (!access.ok) return access.response;
  const parsed = await parseBody(request);
  if ("response" in parsed) return parsed.response;
  const input = parseCatalogToolInput(parsed.body);
  if (!input || input.status !== "draft") {
    return Response.json({ error: "New catalog entries must be valid drafts; verify a source before publishing." }, { status: 400 });
  }
  if (!isUuid(input.category_id)) {
    return Response.json({ error: "Select a valid category." }, { status: 400 });
  }

  const category = await readRows(access.config, "categories", {
    select: "id",
    id: `eq.${input.category_id}`,
    is_active: "eq.true",
    limit: "1",
  });
  if ("response" in category) return category.response;
  if (category.rows.length === 0) {
    return Response.json({ error: "That category is unavailable. Refresh the catalog and try again." }, { status: 400 });
  }

  const url = new URL(`${access.config.url}/rest/v1/tools`);
  url.searchParams.set("select", "id,slug,status");
  const response = await fetch(url, {
    method: "POST",
    headers: {
      ...adminSupabaseHeaders(access.config),
      "Content-Type": "application/json",
      Prefer: "return=representation",
    },
    body: JSON.stringify(input),
    cache: "no-store",
  });
  if (!response.ok) {
    console.error("Could not create admin tool draft", { status: response.status });
    return Response.json({
      error: response.status === 409
        ? "A tool with that name or slug already exists."
        : "Could not create this tool draft.",
    }, { status: response.status === 409 ? 409 : 502 });
  }
  const rows = await response.json();
  if (!Array.isArray(rows) || rows.length !== 1 || !isUuid(rows[0]?.id)) {
    return Response.json({ error: "The database did not confirm the new tool draft." }, { status: 502 });
  }
  revalidateTag(DIRECTORY_TAG);
  return Response.json(rows[0], { status: 201, headers: { "Cache-Control": "no-store" } });
}

export async function PATCH(request: Request) {
  const access = getAdminAccess(request);
  if (!access.ok) return access.response;
  const parsed = await parseBody(request);
  if ("response" in parsed) return parsed.response;
  const body = parsed.body;
  if (!body || typeof body !== "object" || Array.isArray(body) || !("id" in body) || !isUuid(body.id)) {
    return Response.json({ error: "Provide a valid tool ID." }, { status: 400 });
  }
  const input = parseCatalogToolInput(body);
  if (!input || !isUuid(input.category_id)) {
    return Response.json({ error: "Check the tool fields, category, and website URL." }, { status: 400 });
  }

  const category = await readRows(access.config, "categories", {
    select: "id",
    id: `eq.${input.category_id}`,
    is_active: "eq.true",
    limit: "1",
  });
  if ("response" in category) return category.response;
  if (category.rows.length === 0) {
    return Response.json({ error: "That category is unavailable. Refresh the catalog and try again." }, { status: 400 });
  }

  if (input.status === "published") {
    const evidence = await hasVerifiedOfficialSource(access.config, body.id);
    if (!("verified" in evidence)) return evidence.response;
    if (!evidence.verified) {
      return Response.json({ error: "Verify at least one official source before publishing this tool." }, { status: 409 });
    }
  }

  const update: Record<string, unknown> = { ...input };
  if (input.status === "published") update.editorial_checked_at = new Date().toISOString();
  const url = new URL(`${access.config.url}/rest/v1/tools`);
  url.searchParams.set("id", `eq.${body.id}`);
  url.searchParams.set("select", "id,slug,status,editorial_checked_at,updated_at");
  const response = await fetch(url, {
    method: "PATCH",
    headers: {
      ...adminSupabaseHeaders(access.config),
      "Content-Type": "application/json",
      Prefer: "return=representation",
    },
    body: JSON.stringify(update),
    cache: "no-store",
  });
  if (!response.ok) {
    console.error("Could not update admin tool", { status: response.status });
    return Response.json({
      error: response.status === 409
        ? "A tool with that name, slug, or website already exists."
        : "Could not update this tool.",
    }, { status: response.status === 409 ? 409 : 502 });
  }
  const rows = await response.json();
  if (!Array.isArray(rows) || rows.length !== 1) {
    return Response.json({ error: "Tool not found or no update was saved." }, { status: 404 });
  }
  revalidateTag(DIRECTORY_TAG);
  return Response.json(rows[0], { headers: { "Cache-Control": "no-store" } });
}
