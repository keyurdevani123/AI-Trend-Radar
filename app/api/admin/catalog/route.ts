import { adminRows, adminSave, badRequest, getAdminAccess, isUuid, noStore, type AdminConfig } from "@/lib/server/admin";
import { parseCatalogToolInput } from "@/lib/server/admin-validation";

export const runtime = "nodejs";

/** Returns the problem to report, or null when the category can be used. */
async function categoryProblem(config: AdminConfig, id: string): Promise<Response | null> {
  const category = await adminRows(config, "categories", { select: "id", id: `eq.${id}`, is_active: "eq.true", limit: "1" });
  if (!category.ok) return category.response;
  return category.rows.length ? null : badRequest("That category is unavailable. Refresh the catalog and try again.");
}

async function publishingProblem(config: AdminConfig, toolId: string): Promise<Response | null> {
  const source = await adminRows(config, "tool_sources", {
    select: "id", tool_id: `eq.${toolId}`, source_type: "eq.official", verified_at: "not.is.null", limit: "1",
  });
  if (!source.ok) return source.response;
  return source.rows.length ? null : badRequest("Verify at least one official source before publishing this tool.", 409);
}

export async function GET(request: Request) {
  const access = getAdminAccess(request);
  if (!access.ok) return access.response;
  const [tools, categories, sources, pricing] = await Promise.all([
    adminRows(access.config, "tools", {
      select: "id,slug,name,canonical_url,category_id,one_liner,description,audience,use_cases,limitations,status,editorial_checked_at,created_at,updated_at,categories(id,name,slug)",
      order: "name.asc,id.asc",
    }),
    adminRows(access.config, "categories", {
      select: "id,slug,name,description,is_active,sort_order",
      is_active: "eq.true",
      order: "sort_order.asc,id.asc",
    }),
    adminRows(access.config, "tool_sources", {
      select: "id,tool_id,source_type,label,source_url,external_id,verified_at,created_at",
      order: "created_at.desc,id.asc",
    }),
    adminRows(access.config, "tool_pricing_facts", {
      select: "id,tool_id,source_id,pricing_model,plan_label,amount,currency,billing_period,checked_at,valid_until",
      order: "checked_at.desc,id.asc",
    }),
  ]);
  if (!tools.ok) return tools.response;
  if (!categories.ok) return categories.response;
  if (!sources.ok) return sources.response;
  if (!pricing.ok) return pricing.response;
  return Response.json({
    tools: tools.rows, categories: categories.rows, sources: sources.rows, pricing: pricing.rows,
  }, noStore);
}

export async function POST(request: Request) {
  const access = getAdminAccess(request);
  if (!access.ok) return access.response;
  const input = parseCatalogToolInput(await request.json().catch(() => null));
  if (!input || input.status !== "draft") {
    return badRequest("New catalog entries must be valid drafts; verify a source before publishing.");
  }
  if (!isUuid(input.category_id)) return badRequest("Select a valid category.");
  const problem = await categoryProblem(access.config, input.category_id);
  if (problem) return problem;
  return adminSave(access.config, "tools", {
    select: "id,slug,status",
    values: input,
    messages: { failed: "Could not create this tool draft.", conflict: "A tool with that name, slug, or website already exists." },
  });
}

export async function PATCH(request: Request) {
  const access = getAdminAccess(request);
  if (!access.ok) return access.response;
  const body = await request.json().catch(() => null);
  if (!isUuid(body?.id)) return badRequest("Provide a valid tool ID.");
  const input = parseCatalogToolInput(body);
  if (!input || !isUuid(input.category_id)) return badRequest("Check the tool fields, category, and website URL.");

  const publishing = input.status === "published";
  const problem = await categoryProblem(access.config, input.category_id) ??
    (publishing ? await publishingProblem(access.config, body.id) : null);
  if (problem) return problem;
  return adminSave(access.config, "tools", {
    id: body.id,
    select: "id,slug,status,editorial_checked_at,updated_at",
    values: { ...input, ...(publishing ? { editorial_checked_at: new Date().toISOString() } : {}) },
    messages: { failed: "Could not update this tool.", conflict: "A tool with that name, slug, or website already exists." },
  });
}
