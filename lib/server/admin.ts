import { revalidateTag } from "next/cache";
import { isAuthorizedAdmin } from "../admin-auth";
import { DIRECTORY_TAG } from "./directory";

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
): Promise<{ ok: true; response: Response } | { ok: false; status: number; missing: boolean; response: Response }> {
  const url = new URL(`${config.url}/rest/v1/${resource}`);
  for (const [name, value] of Object.entries(query)) url.searchParams.set(name, value);
  const response = await fetch(url, {
    method,
    headers: {
      apikey: config.key,
      Authorization: `Bearer ${config.key}`,
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      ...(prefer ? { Prefer: prefer } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    cache: "no-store",
    signal: AbortSignal.timeout(8000),
  }).catch(() => new Response(null, { status: 504 }));
  if (response.ok) return { ok: true, response };
  console.error("Admin database request failed", { resource, status: response.status });
  // An unknown table is 404; an unknown column or status value on a known table is 400.
  return {
    ok: false,
    status: response.status,
    missing: response.status === 404 || response.status === 400,
    response: Response.json({ error: "The database could not complete this request." }, { status: 502 }),
  };
}

const PAGE = 1000;

/** Supabase returns at most 1,000 rows per response. A `limit` in the query reads just that many. */
export async function adminRows(
  config: AdminConfig,
  resource: string,
  query: Record<string, string>,
): Promise<{ ok: true; rows: AdminRow[] } | { ok: false; response: Response }> {
  const rows: AdminRow[] = [];
  for (;;) {
    const result = await adminRequest(config, resource, {
      query: { limit: String(PAGE), offset: String(rows.length), ...query },
    });
    if (!result.ok) return result;
    const page = await result.response.json() as AdminRow[];
    rows.push(...page);
    if (query.limit || page.length < PAGE) return { ok: true, rows };
  }
}

/** Creates (no `id`) or updates one row, refreshes the public pages, and answers with the saved row. */
export async function adminSave(
  config: AdminConfig,
  table: string,
  { id, select, values, messages }: {
    id?: string;
    select: string;
    values: unknown;
    messages: { failed: string; conflict?: string };
  },
): Promise<Response> {
  const result = await adminRequest(config, table, {
    method: id ? "PATCH" : "POST",
    query: { ...(id ? { id: `eq.${id}` } : {}), select },
    body: values,
    prefer: "return=representation",
  });
  if (!result.ok) {
    return result.status === 409 && messages.conflict
      ? Response.json({ error: messages.conflict }, { status: 409 })
      : Response.json({ error: messages.failed }, { status: 502 });
  }
  const rows = await result.response.json() as AdminRow[];
  if (rows.length !== 1) {
    return id
      ? Response.json({ error: "This item no longer exists. Refresh and try again." }, { status: 404 })
      : Response.json({ error: messages.failed }, { status: 502 });
  }
  revalidateTag(DIRECTORY_TAG);
  return Response.json(rows[0], { ...noStore, status: id ? 200 : 201 });
}

export const badRequest = (error: string, status = 400) => Response.json({ error }, { status });

export const MIGRATION_MESSAGE =
  "Autopilot is not set up yet. Run supabase/migrations/20261231090000_autopilot.sql in the Supabase SQL editor.";

export const noStore = { headers: { "Cache-Control": "no-store" } };
