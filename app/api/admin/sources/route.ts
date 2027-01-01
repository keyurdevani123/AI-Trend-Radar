import { revalidateTag } from "next/cache";
import { adminSupabaseHeaders, getAdminAccess, isUuid } from "@/lib/server/admin";
import { parseSourceInput } from "@/lib/server/admin-validation";
import { DIRECTORY_TAG } from "@/lib/server/directory";

export const runtime = "nodejs";

async function readSource(config: { url: string; key: string }, id: string) {
  const url = new URL(`${config.url}/rest/v1/tool_sources`);
  url.searchParams.set("select", "id,tool_id,source_type,source_url,external_id");
  url.searchParams.set("id", `eq.${id}`);
  url.searchParams.set("limit", "1");
  const response = await fetch(url, {
    headers: adminSupabaseHeaders(config),
    cache: "no-store",
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) {
    console.error("Admin source lookup failed", { status: response.status });
    return { response: Response.json({ error: "Could not verify this source record." }, { status: 502 }) };
  }
  const rows = await response.json();
  if (!Array.isArray(rows)) return { response: Response.json({ error: "The database returned invalid source data." }, { status: 502 }) };
  return { row: rows[0] as Record<string, unknown> | undefined };
}

function sourceIdentityMatches(row: Record<string, unknown>) {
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

async function readBody(request: Request) {
  try {
    return { body: await request.json() as unknown };
  } catch {
    return { response: Response.json({ error: "Please submit valid source data." }, { status: 400 }) };
  }
}

export async function POST(request: Request) {
  const access = getAdminAccess(request);
  if (!access.ok) return access.response;
  const parsed = await readBody(request);
  if ("response" in parsed) return parsed.response;
  const input = parseSourceInput(parsed.body);
  if (!input || !isUuid(input.tool_id)) {
    return Response.json({ error: "Check the tool, source type, label, URL, and external ID." }, { status: 400 });
  }
  if ((input.source_type === "github" || input.source_type === "hacker_news") && !sourceIdentityMatches({
    source_type: input.source_type,
    source_url: input.source_url,
    external_id: input.external_id,
  })) {
    return Response.json({ error: "The source URL and external ID must refer to the same GitHub repository or Hacker News story." }, { status: 400 });
  }

  const url = new URL(`${access.config.url}/rest/v1/tool_sources`);
  url.searchParams.set("select", "id,tool_id,source_type,label,source_url,external_id,verified_at");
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
    console.error("Could not add admin source", { status: response.status });
    return Response.json({
      error: response.status === 409
        ? "That source is already linked to this tool."
        : "Could not add this source.",
    }, { status: response.status === 409 ? 409 : 502 });
  }
  const rows = await response.json();
  if (!Array.isArray(rows) || rows.length !== 1) {
    return Response.json({ error: "The database did not confirm the new source." }, { status: 502 });
  }
  revalidateTag(DIRECTORY_TAG);
  return Response.json(rows[0], { status: 201, headers: { "Cache-Control": "no-store" } });
}

export async function PATCH(request: Request) {
  const access = getAdminAccess(request);
  if (!access.ok) return access.response;
  const parsed = await readBody(request);
  if ("response" in parsed) return parsed.response;
  const body = parsed.body;
  if (
    !body || typeof body !== "object" || Array.isArray(body) ||
    !("id" in body) || !isUuid(body.id) ||
    !("verified" in body) || typeof body.verified !== "boolean"
  ) {
    return Response.json({ error: "Provide a valid source ID and verification state." }, { status: 400 });
  }
  const current = await readSource(access.config, body.id);
  if ("response" in current) return current.response;
  if (!current.row) return Response.json({ error: "Source not found." }, { status: 404 });
  if (body.verified && !sourceIdentityMatches(current.row)) {
    return Response.json({ error: "The source URL and external ID do not match; correct the source before verifying it." }, { status: 409 });
  }

  const url = new URL(`${access.config.url}/rest/v1/tool_sources`);
  url.searchParams.set("id", `eq.${body.id}`);
  url.searchParams.set("select", "id,tool_id,source_type,label,source_url,external_id,verified_at");
  const response = await fetch(url, {
    method: "PATCH",
    headers: {
      ...adminSupabaseHeaders(access.config),
      "Content-Type": "application/json",
      Prefer: "return=representation",
    },
    body: JSON.stringify({ verified_at: body.verified ? new Date().toISOString() : null }),
    cache: "no-store",
  });
  if (!response.ok) {
    console.error("Could not update source verification", { status: response.status });
    return Response.json({ error: "Could not update source verification." }, { status: 502 });
  }
  const rows = await response.json();
  if (!Array.isArray(rows) || rows.length !== 1) return Response.json({ error: "Source not found." }, { status: 404 });
  revalidateTag(DIRECTORY_TAG);
  return Response.json(rows[0], { headers: { "Cache-Control": "no-store" } });
}
