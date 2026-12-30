import { isAuthorizedAdmin } from "@/lib/admin-auth";

export const runtime = "nodejs";

function getConfig() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  return url && key ? { url: url.replace(/\/$/, ""), key } : null;
}

function authorize(request: Request) {
  if (!process.env.ADMIN_API_TOKEN) {
    return Response.json({ error: "Admin review is not configured on this site." }, { status: 503 });
  }
  if (!isAuthorizedAdmin(request.headers.get("authorization"), process.env.ADMIN_API_TOKEN)) {
    return Response.json({ error: "A valid admin token is required." }, { status: 401 });
  }
  return null;
}

export async function GET(request: Request) {
  const authError = authorize(request);
  if (authError) return authError;
  const config = getConfig();
  if (!config) return Response.json({ error: "Candidate storage is not configured." }, { status: 503 });

  const response = await fetch(
    `${config.url}/rest/v1/tool_candidates?select=id,repository_url,full_name,description,homepage_url,language,topics,stars,forks,open_issues,github_pushed_at,last_seen_at&status=eq.pending&order=stars.desc&limit=100`,
    {
      headers: { apikey: config.key, Authorization: `Bearer ${config.key}` },
      cache: "no-store",
    },
  );
  if (!response.ok) {
    console.error("Could not load GitHub candidate queue", { status: response.status });
    return Response.json({ error: "Could not load the GitHub candidate queue." }, { status: 502 });
  }
  return Response.json(await response.json(), { headers: { "Cache-Control": "no-store" } });
}

export async function PATCH(request: Request) {
  const authError = authorize(request);
  if (authError) return authError;
  const config = getConfig();
  if (!config) return Response.json({ error: "Candidate storage is not configured." }, { status: 503 });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Please submit valid review data." }, { status: 400 });
  }
  if (
    !body || typeof body !== "object" || Array.isArray(body) ||
    !("id" in body) || typeof body.id !== "string" ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(body.id) ||
    !("status" in body) || (body.status !== "reviewed" && body.status !== "rejected")
  ) {
    return Response.json({ error: "Provide a valid candidate ID and review status." }, { status: 400 });
  }

  const response = await fetch(
    `${config.url}/rest/v1/tool_candidates?id=eq.${encodeURIComponent(body.id)}&status=eq.pending`,
    {
      method: "PATCH",
      headers: {
        apikey: config.key,
        Authorization: `Bearer ${config.key}`,
        "Content-Type": "application/json",
        Prefer: "return=representation",
      },
      body: JSON.stringify({ status: body.status }),
      cache: "no-store",
    },
  );
  if (!response.ok) {
    console.error("Could not update GitHub candidate review status", { status: response.status });
    return Response.json({ error: "Could not update this candidate." }, { status: 502 });
  }
  const updated = await response.json();
  if (!Array.isArray(updated) || updated.length === 0) {
    return Response.json({ error: "Candidate not found or already reviewed." }, { status: 404 });
  }
  return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}
