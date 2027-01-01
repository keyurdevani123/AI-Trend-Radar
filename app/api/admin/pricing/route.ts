import { adminRows, adminSave, badRequest, getAdminAccess, isUuid } from "@/lib/server/admin";
import { parsePricingInput } from "@/lib/server/admin-validation";

export const runtime = "nodejs";

const MAX_VALID_MS = 90 * 24 * 60 * 60 * 1000;

export async function POST(request: Request) {
  const access = getAdminAccess(request);
  if (!access.ok) return access.response;
  const input = parsePricingInput(await request.json().catch(() => null));
  if (!input || !isUuid(input.tool_id) || !isUuid(input.source_id)) {
    return badRequest("Check the pricing model, amount, currency, source, and expiry.");
  }
  const validFor = Date.parse(input.valid_until) - Date.now();
  if (validFor <= 0 || validFor > MAX_VALID_MS) return badRequest("Pricing evidence must expire within the next 90 days.");

  const source = await adminRows(access.config, "tool_sources", {
    select: "id",
    id: `eq.${input.source_id}`,
    tool_id: `eq.${input.tool_id}`,
    source_type: "eq.official",
    verified_at: "not.is.null",
    limit: "1",
  });
  if (!source.ok) return source.response;
  if (source.rows.length === 0) return badRequest("Select a verified official source linked to this tool.");

  return adminSave(access.config, "tool_pricing_facts", {
    select: "id,tool_id,source_id,pricing_model,plan_label,amount,currency,billing_period,checked_at,valid_until",
    values: { ...input, checked_at: new Date().toISOString() },
    messages: { failed: "Could not save this pricing fact." },
  });
}
