import { revalidateTag } from "next/cache";
import { adminSupabaseHeaders, getAdminAccess, isUuid } from "@/lib/server/admin";
import { parsePricingInput } from "@/lib/server/admin-validation";
import { DIRECTORY_TAG } from "@/lib/server/directory";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const access = getAdminAccess(request);
  if (!access.ok) return access.response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Please submit valid pricing data." }, { status: 400 });
  }
  const input = parsePricingInput(body);
  if (!input || !isUuid(input.tool_id) || !isUuid(input.source_id)) {
    return Response.json({ error: "Check the pricing model, amount, currency, source, and expiry." }, { status: 400 });
  }
  const now = Date.now();
  const validUntil = Date.parse(input.valid_until);
  if (validUntil <= now || validUntil > now + 90 * 24 * 60 * 60 * 1000) {
    return Response.json({ error: "Pricing evidence must expire within the next 90 days." }, { status: 400 });
  }

  const sourceUrl = new URL(`${access.config.url}/rest/v1/tool_sources`);
  sourceUrl.searchParams.set("select", "id");
  sourceUrl.searchParams.set("id", `eq.${input.source_id}`);
  sourceUrl.searchParams.set("tool_id", `eq.${input.tool_id}`);
  sourceUrl.searchParams.set("source_type", "eq.official");
  sourceUrl.searchParams.set("verified_at", "not.is.null");
  sourceUrl.searchParams.set("limit", "1");
  const sourceResponse = await fetch(sourceUrl, {
    headers: adminSupabaseHeaders(access.config),
    cache: "no-store",
    signal: AbortSignal.timeout(8000),
  });
  if (!sourceResponse.ok) {
    console.error("Could not validate pricing evidence source", { status: sourceResponse.status });
    return Response.json({ error: "Could not validate the pricing source." }, { status: 502 });
  }
  const sourceRows = await sourceResponse.json();
  if (!Array.isArray(sourceRows) || sourceRows.length !== 1) {
    return Response.json({ error: "Select a verified official source linked to this tool." }, { status: 400 });
  }

  const url = new URL(`${access.config.url}/rest/v1/tool_pricing_facts`);
  url.searchParams.set("select", "id,tool_id,source_id,pricing_model,plan_label,amount,currency,billing_period,checked_at,valid_until");
  const response = await fetch(url, {
    method: "POST",
    headers: {
      ...adminSupabaseHeaders(access.config),
      "Content-Type": "application/json",
      Prefer: "return=representation",
    },
    body: JSON.stringify({ ...input, checked_at: new Date().toISOString() }),
    cache: "no-store",
  });
  if (!response.ok) {
    console.error("Could not save admin pricing fact", { status: response.status });
    return Response.json({ error: "Could not save this pricing fact." }, { status: 502 });
  }
  const rows = await response.json();
  if (!Array.isArray(rows) || rows.length !== 1) {
    return Response.json({ error: "The database did not confirm the pricing fact." }, { status: 502 });
  }
  revalidateTag(DIRECTORY_TAG);
  return Response.json(rows[0], { status: 201, headers: { "Cache-Control": "no-store" } });
}
