import { revalidateTag } from "next/cache";
import { adminRequest, getAdminAccess, MIGRATION_MESSAGE, noStore, type AdminRow } from "@/lib/server/admin";
import { parseReviewAction } from "@/lib/server/admin-validation";
import { DIRECTORY_TAG } from "@/lib/server/directory";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const access = getAdminAccess(request);
  if (!access.ok) return access.response;
  const [candidates, submissions] = await Promise.all([
    adminRequest(access.config, "tool_candidates", {
      query: {
        select: "id,full_name,repository_url,description,stars,draft,decision_reasons,confidence,evaluated_at",
        status: "eq.held", order: "stars.desc", limit: "100",
      },
    }),
    adminRequest(access.config, "submissions", {
      query: {
        select: "id,name,url,reason,submitter_email,draft,decision_reasons,evaluated_at,tool_id",
        status: "eq.held", order: "submitted_at.desc", limit: "100",
      },
    }),
  ]);
  for (const result of [candidates, submissions]) {
    if (!result.ok) return result.missing ? Response.json({ error: MIGRATION_MESSAGE }, { status: 409 }) : result.response;
  }
  return Response.json({
    submissions: await submissions.response.json(),
    candidates: await candidates.response.json(),
  }, noStore);
}

export async function POST(request: Request) {
  const access = getAdminAccess(request);
  if (!access.ok) return access.response;
  const input = parseReviewAction(await request.json().catch(() => null));
  if (!input) return Response.json({ error: "Choose a valid item and action." }, { status: 400 });
  const { config } = access;

  if (input.action === "unpublish") {
    const result = await adminRequest(config, "rpc/unpublish_listing", {
      method: "POST", body: { p_tool_id: input.id, p_reason: "Removed by the owner.", p_actor: "admin" },
    });
    if (!result.ok) return result.response;
    if (await result.response.json() !== true) return Response.json({ error: "This listing is no longer published." }, { status: 404 });
    revalidateTag(DIRECTORY_TAG);
    return Response.json({ ok: true }, noStore);
  }

  const table = input.kind === "candidate" ? "tool_candidates" : "submissions";
  if (input.action === "dismiss") {
    const result = await adminRequest(config, table, {
      method: "PATCH",
      query: { id: `eq.${input.id}`, status: "eq.held", select: "id" },
      body: { status: "rejected", draft: null },
      prefer: "return=representation",
    });
    if (!result.ok) return result.response;
    const updated = await result.response.json() as AdminRow[];
    return updated.length
      ? Response.json({ ok: true }, noStore)
      : Response.json({ error: "This item was already handled." }, { status: 404 });
  }

  const item = await adminRequest(config, table, { query: { select: "draft", id: `eq.${input.id}`, status: "eq.held", limit: "1" } });
  if (!item.ok) return item.response;
  const [row] = await item.response.json() as AdminRow[];
  if (!row?.draft) return Response.json({ error: "This item has no ready draft. Add it from the Listings tab instead." }, { status: 409 });
  const published = await adminRequest(config, "rpc/publish_listing", {
    method: "POST",
    body: {
      p_profile: row.draft,
      p_actor: "admin",
      ...(input.kind === "candidate" ? { p_candidate_id: input.id } : { p_submission_id: input.id }),
    },
  });
  if (!published.ok) return published.response;
  const { outcome, slug } = await published.response.json() as { outcome: string; slug?: string };
  if (outcome === "duplicate") return Response.json({ error: "This tool is already in the directory, so the item was closed." }, { status: 409 });
  if (outcome !== "published") return Response.json({ error: "This item was already handled." }, { status: 404 });
  revalidateTag(DIRECTORY_TAG);
  return Response.json({ ok: true, slug }, noStore);
}
