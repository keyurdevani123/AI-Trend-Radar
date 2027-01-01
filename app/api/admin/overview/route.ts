import { adminRequest, getAdminAccess, noStore, type AdminConfig, type AdminRow } from "@/lib/server/admin";

export const runtime = "nodejs";

/** Counts in the database, so totals stay right beyond the 1,000-row response limit. */
async function count(config: AdminConfig, table: string, query: Record<string, string>): Promise<number | null> {
  const result = await adminRequest(config, table, { method: "HEAD", query: { select: "id", ...query }, prefer: "count=exact" });
  if (!result.ok) return null;
  const total = Number(result.response.headers.get("content-range")?.split("/")[1]);
  return Number.isFinite(total) ? total : null;
}

async function rows(config: AdminConfig, table: string, query: Record<string, string>): Promise<AdminRow[] | null> {
  const result = await adminRequest(config, table, { query });
  return result.ok ? await result.response.json() as AdminRow[] : null;
}

export async function GET(request: Request) {
  const access = getAdminAccess(request);
  if (!access.ok) return access.response;
  const { config } = access;

  const published = await count(config, "tools", { status: "eq.published" });
  if (published === null) return Response.json({ error: "Could not load admin overview data." }, { status: 502 });

  const settings = await rows(config, "autopilot_settings", { select: "enabled,max_publish_per_run,min_stars,min_confidence", limit: "1" });
  if (!settings?.[0]) return Response.json({ published, needsYou: 0, autopilot: null }, noStore);

  const [heldCandidates, heldSubmissions, waiting, drafts, runs, recent] = await Promise.all([
    count(config, "tool_candidates", { status: "eq.held" }),
    count(config, "submissions", { status: "eq.held" }),
    count(config, "tool_candidates", { status: "eq.pending" }),
    count(config, "tools", { status: "eq.draft" }),
    rows(config, "pipeline_runs", { select: "id,started_at,finished_at,status,stats,errors", order: "started_at.desc", limit: "6" }),
    rows(config, "tools", {
      select: "id,slug,name,one_liner,content_origin,created_at,categories(name)",
      status: "eq.published",
      content_origin: "neq.editorial",
      editorial_checked_at: "is.null",
      order: "created_at.desc",
      limit: "30",
    }),
  ]);
  return Response.json({
    published,
    needsYou: (heldCandidates ?? 0) + (heldSubmissions ?? 0),
    autopilot: { settings: settings[0], waiting, drafts, runs: runs ?? [], recent: recent ?? [] },
  }, noStore);
}
