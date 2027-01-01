import { adminRows, adminSave, badRequest, getAdminAccess, isUuid } from "@/lib/server/admin";
import { parseSourceInput, sourceIdentityMatches } from "@/lib/server/admin-validation";

export const runtime = "nodejs";

const COLUMNS = "id,tool_id,source_type,label,source_url,external_id,verified_at";

export async function POST(request: Request) {
  const access = getAdminAccess(request);
  if (!access.ok) return access.response;
  const input = parseSourceInput(await request.json().catch(() => null));
  if (!input || !isUuid(input.tool_id)) return badRequest("Check the tool, source type, label, URL, and external ID.");
  if (["github", "hacker_news"].includes(input.source_type) && !sourceIdentityMatches(input)) {
    return badRequest("The source URL and external ID must refer to the same GitHub repository or Hacker News story.");
  }
  return adminSave(access.config, "tool_sources", {
    select: COLUMNS,
    values: input,
    messages: { failed: "Could not add this source.", conflict: "That source is already linked to this tool." },
  });
}

export async function PATCH(request: Request) {
  const access = getAdminAccess(request);
  if (!access.ok) return access.response;
  const body = await request.json().catch(() => null);
  if (!isUuid(body?.id) || typeof body.verified !== "boolean") {
    return badRequest("Provide a valid source ID and verification state.");
  }
  const current = await adminRows(access.config, "tool_sources", {
    select: "source_type,source_url,external_id", id: `eq.${body.id}`, limit: "1",
  });
  if (!current.ok) return current.response;
  if (!current.rows[0]) return badRequest("Source not found.", 404);
  if (body.verified && !sourceIdentityMatches(current.rows[0])) {
    return badRequest("The source URL and external ID do not match; correct the source before verifying it.", 409);
  }
  return adminSave(access.config, "tool_sources", {
    id: body.id,
    select: COLUMNS,
    values: { verified_at: body.verified ? new Date().toISOString() : null },
    messages: { failed: "Could not update source verification." },
  });
}
