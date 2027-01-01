import { isAuthorizedAdmin } from "../admin-auth";

export type AdminConfig = { url: string; key: string };
export type AdminAccess =
  | { ok: true; config: AdminConfig }
  | { ok: false; response: Response };

export function getAdminAccess(request: Request): AdminAccess {
  const token = process.env.ADMIN_API_TOKEN;
  if (!token) {
    return {
      ok: false,
      response: Response.json({ error: "Admin access is not configured on this site." }, { status: 503 }),
    };
  }
  if (!isAuthorizedAdmin(request.headers.get("authorization"), token)) {
    return {
      ok: false,
      response: Response.json({ error: "A valid admin token is required." }, { status: 401 }),
    };
  }
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    return {
      ok: false,
      response: Response.json({ error: "Admin database access is not configured." }, { status: 503 }),
    };
  }
  return { ok: true, config: { url: url.replace(/\/$/, ""), key } };
}

export function adminSupabaseHeaders(config: AdminConfig): HeadersInit {
  return { apikey: config.key, Authorization: `Bearer ${config.key}` };
}

export function isUuid(value: unknown): value is string {
  return typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

export type AdminRow = Record<string, unknown>;

/** Calls the database with the server key. `missing` means the autopilot migration has not been applied. */
export async function adminRequest(
  config: AdminConfig,
  resource: string,
  { query = {}, method = "GET", body, prefer }: {
    query?: Record<string, string>;
    method?: "GET" | "HEAD" | "POST" | "PATCH";
    body?: unknown;
    prefer?: string;
  } = {},
): Promise<{ ok: true; response: Response } | { ok: false; missing: boolean; response: Response }> {
  const url = new URL(`${config.url}/rest/v1/${resource}`);
  for (const [name, value] of Object.entries(query)) url.searchParams.set(name, value);
  const response = await fetch(url, {
    method,
    headers: {
      ...adminSupabaseHeaders(config),
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      ...(prefer ? { Prefer: prefer } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    cache: "no-store",
    signal: AbortSignal.timeout(8000),
  });
  if (response.ok) return { ok: true, response };
  console.error("Admin database request failed", { resource, status: response.status });
  // An unknown table is 404; an unknown column or status value on a known table is 400.
  return {
    ok: false,
    missing: response.status === 404 || response.status === 400,
    response: Response.json({ error: "The database could not complete this request." }, { status: 502 }),
  };
}

export const MIGRATION_MESSAGE =
  "Autopilot is not set up yet. Run supabase/migrations/20261231090000_autopilot.sql in the Supabase SQL editor.";

export const noStore = { headers: { "Cache-Control": "no-store" } };
