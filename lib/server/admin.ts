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
