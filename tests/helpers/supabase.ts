import { readFileSync, readdirSync } from "node:fs";
import { after } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";

/**
 * A local stand-in for Supabase: real Postgres with the project's real SQL, behind the small part of
 * the PostgREST protocol this project uses. It keeps PostgREST's strictness where that has bitten before:
 * a 1,000-row response cap, uniform keys in bulk writes, and 404 for unknown tables.
 */
export async function startSupabase({ migrations = true }: { migrations?: boolean } = {}) {
  // Booting Postgres is slow, so tests in a file share one server and start from an emptied database.
  const db = migrations ? await (shared ??= boot(true)) : await boot(false);
  if (migrations) await reset(db);
  return { db, fetch: ((input: string | URL, init?: RequestInit) => handle(db, new URL(input), init)) as typeof fetch };
}

const root = new URL("../../supabase/", import.meta.url);
const files = readdirSync(new URL("migrations/", root)).sort();
const read = (path: string) => readFileSync(new URL(path, root), "utf8");
let shared: Promise<PGlite> | undefined;

// An open database keeps the test process alive.
const opened: PGlite[] = [];
after(async () => { for (const db of opened) await db.close(); });

async function boot(allMigrations: boolean): Promise<PGlite> {
  const db = await PGlite.create({ extensions: { pgcrypto } });
  opened.push(db);
  await db.exec("create role anon; create role authenticated; create role service_role bypassrls;");
  await db.exec(read("schema.sql"));
  for (const file of allMigrations ? files : files.slice(0, 1)) await db.exec(read(`migrations/${file}`));
  return db;
}

/** Empties every table, then re-runs the idempotent migrations to restore their built-in rows. */
async function reset(db: PGlite): Promise<void> {
  const { rows } = await db.query<{ tables: string }>(
    "select string_agg(format('public.%I', tablename), ', ') as tables from pg_tables where schemaname = 'public'");
  await db.exec(`truncate ${rows[0].tables} cascade`);
  for (const file of files) await db.exec(read(`migrations/${file}`));
}

const RESERVED = new Set(["select", "order", "limit", "offset", "on_conflict"]);
const ident = (name: string) => {
  if (!/^[a-z_][a-z0-9_]*$/.test(name)) throw new Error(`Unsupported identifier: ${name}`);
  return `"${name}"`;
};
const failure = (status: number, message: string) => Response.json({ message }, { status });

function condition(column: string, expression: string, values: unknown[]): string {
  const bind = (value: unknown) => `$${values.push(value)}`;
  if (expression === "is.null") return `${column} is null`;
  if (expression === "not.is.null") return `${column} is not null`;
  const list = expression.match(/^in\.\((.*)\)$/);
  if (list) return `${column}::text in (${list[1].split(",").map(bind).join(",")})`;
  const [, operator, value] = expression.match(/^(eq|neq|lt|lte|gt|gte)\.([\s\S]*)$/) ?? [];
  if (!operator) throw new Error(`Unsupported filter: ${expression}`);
  return `${column} ${{ eq: "=", neq: "<>", lt: "<", lte: "<=", gt: ">", gte: ">=" }[operator]} ${bind(value)}`;
}

function where(table: string, url: URL, values: unknown[]): string {
  const parts = [...url.searchParams].filter(([key]) => !RESERVED.has(key)).map(([key, expression]) => {
    const [first, second] = key.split(".");
    return second
      ? `exists (select 1 from public.${ident(first)} e where e.id = t.tool_id and ${condition(`e.${ident(second)}`, expression, values)})`
      : condition(`t.${ident(first)}`, expression, values);
  });
  return parts.length ? `where ${parts.join(" and ")}` : "";
}

function columns(select: string | null): string {
  if (!select || select === "*") return "t.*";
  return select.match(/[^,(]+(\([^)]*\))?/g)!.map((item) => {
    const embedded = item.match(/^([a-z_]+)(?:!inner)?\(([^)]*)\)$/);
    if (!embedded) return `t.${ident(item)}`;
    const key = embedded[1] === "categories" ? "category_id" : "tool_id";
    const fields = embedded[2].split(",").map((field) => `'${field}', e.${ident(field)}`).join(", ");
    return `(select json_build_object(${fields}) from public.${ident(embedded[1])} e where e.id = t.${key}) as ${ident(embedded[1])}`;
  }).join(", ");
}

async function handle(db: PGlite, url: URL, init: RequestInit = {}): Promise<Response> {
  const method = init.method ?? "GET";
  const prefer = new Headers(init.headers).get("prefer") ?? "";
  const resource = url.pathname.replace(/^\/rest\/v1\//, "");
  const body = init.body ? JSON.parse(String(init.body)) : undefined;
  try {
    if (resource.startsWith("rpc/")) return await callFunction(db, resource.slice(4), body);
    const exists = await db.query("select 1 from information_schema.tables where table_schema = 'public' and table_name = $1", [resource]);
    if (exists.rows.length === 0) return failure(404, `Could not find the table 'public.${resource}'`);
    const table = `public.${ident(resource)}`;
    const values: unknown[] = [];
    const run = async (sql: string) => {
      const result = await db.query<{ rows: unknown[] }>(`with t as (${sql}) select coalesce(json_agg(t), '[]') as rows from t`, values);
      return result.rows[0].rows;
    };
    const returns = prefer.includes("return=representation");
    const respond = (rows: unknown, status: number) => returns ? Response.json(rows, { status }) : new Response(null, { status: 204 });

    if (method === "GET" || method === "HEAD") {
      const order = url.searchParams.get("order")?.split(",").map((part) => {
        const [column, direction = "asc"] = part.split(".");
        return `t.${ident(column)} ${direction === "desc" ? "desc" : "asc"}`;
      });
      const filter = where(resource, url, values);
      const total = prefer.includes("count=exact")
        ? (await db.query<{ n: number }>(`select count(*)::int as n from ${table} t ${filter}`, [...values])).rows[0].n
        : null;
      const limit = Math.min(Number(url.searchParams.get("limit") ?? 1000), 1000);
      const rows = await run(`select ${columns(url.searchParams.get("select"))} from ${table} t ${filter}
        ${order ? `order by ${order.join(", ")}` : ""} limit ${limit} offset ${Number(url.searchParams.get("offset") ?? 0)}`);
      const headers = { "content-range": `${rows.length ? `0-${rows.length - 1}` : "*"}/${total ?? "*"}` };
      return method === "HEAD" ? new Response(null, { headers }) : Response.json(rows, { headers });
    }
    if (method === "DELETE") {
      await db.query(`delete from ${table} t ${where(resource, url, values)}`, values);
      return new Response(null, { status: 204 });
    }
    const rows: Record<string, unknown>[] = Array.isArray(body) ? body : [body];
    const keys = Object.keys(rows[0]);
    if (rows.some((row) => Object.keys(row).sort().join() !== [...keys].sort().join())) {
      return failure(400, "All object keys must match");
    }
    const names = keys.map(ident);
    if (method === "PATCH") {
      values.push(JSON.stringify(rows[0]));
      const filter = where(resource, url, values);
      return respond(await run(`update ${table} t set ${names.map((name) => `${name} = p.${name}`).join(", ")}
        from json_populate_record(null::${table}, $1::json) p ${filter} returning ${columns(url.searchParams.get("select"))}`), 200);
    }
    values.push(JSON.stringify(rows));
    const conflict = url.searchParams.get("on_conflict")?.split(",").map(ident).join(", ");
    const onConflict = prefer.includes("ignore-duplicates")
      ? "on conflict do nothing"
      : prefer.includes("merge-duplicates") && conflict
        ? `on conflict (${conflict}) do update set ${names.map((name) => `${name} = excluded.${name}`).join(", ")}`
        : "";
    return respond(await run(`insert into ${table} as t (${names.join(", ")})
      select ${names.join(", ")} from json_populate_recordset(null::${table}, $1::json) ${onConflict}
      returning ${columns(url.searchParams.get("select"))}`), 201);
  } catch (error) {
    const code = (error as { code?: string }).code;
    return failure(code === "23505" ? 409 : 400, error instanceof Error ? error.message : "Query failed");
  }
}

async function callFunction(db: PGlite, name: string, args: Record<string, unknown>): Promise<Response> {
  const signature = await db.query<{ names: string[]; types: string[] }>(
    `select proargnames as names, array(select format_type(oid, null) from unnest(proargtypes::oid[]) with ordinality a(oid, n) order by n) as types
     from pg_proc where proname = $1 and pronamespace = 'public'::regnamespace`, [name]);
  if (signature.rows.length === 0) return failure(404, `Could not find the function public.${name}`);
  const { names, types } = signature.rows[0];
  const entries = Object.entries(args);
  const call = entries.map(([key], index) => `${ident(key)} => $${index + 1}::${types[names.indexOf(key)]}`).join(", ");
  const values = entries.map(([, value]) => (value !== null && typeof value === "object" ? JSON.stringify(value) : value));
  const result = await db.query<{ value: unknown }>(`select to_json(public.${ident(name)}(${call})) as value`, values);
  return Response.json(result.rows[0].value);
}
