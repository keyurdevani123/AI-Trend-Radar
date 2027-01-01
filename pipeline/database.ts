import { request, type Fetch } from "./http.ts";

export type Row = Record<string, unknown>;
export type Filters = Record<string, string>;

/** The subset of PostgREST the pipeline uses. Filters use PostgREST operators, e.g. `eq.value`. */
export type Database = {
  select<T = Row>(table: string, filters: Filters, limit?: number): Promise<T[]>;
  insert(table: string, rows: Row[]): Promise<void>;
  upsert<T = Row>(table: string, conflict: string, rows: Row[], returning: string): Promise<T[]>;
  update(table: string, filters: Filters, values: Row): Promise<void>;
  remove(table: string, filters: Filters): Promise<void>;
  rpc<T = unknown>(name: string, args: Row): Promise<T>;
};

/** Supabase returns at most 1,000 rows per response, so larger reads and writes are split. */
const PAGE = 1000;
const WRITE_BATCH = 500;

export function createDatabase(baseUrl: string, key: string, fetchImpl: Fetch = fetch): Database {
  const root = `${baseUrl.replace(/\/$/, "")}/rest/v1`;
  const headers = { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" };

  function urlFor(resource: string, params: Filters = {}): URL {
    const url = new URL(`${root}/${resource}`);
    for (const [name, value] of Object.entries(params)) url.searchParams.set(name, value);
    return url;
  }
  const send = (url: URL, method: string, body?: unknown, prefer = "return=minimal") =>
    request(url, {
      method,
      headers: { ...headers, Prefer: prefer },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    }, { fetchImpl });

  return {
    async select<T>(table: string, filters: Filters, limit = PAGE) {
      const rows: T[] = [];
      while (rows.length < limit) {
        const size = Math.min(PAGE, limit - rows.length);
        const response = await request(
          urlFor(table, { ...filters, limit: String(size), offset: String(rows.length) }),
          { headers },
          { fetchImpl },
        );
        const page = await response.json() as T[];
        if (!Array.isArray(page)) throw new Error(`The database returned invalid ${table} data.`);
        rows.push(...page);
        if (page.length < size) break;
      }
      return rows;
    },
    async insert(table, rows) {
      for (let start = 0; start < rows.length; start += WRITE_BATCH) {
        await send(urlFor(table), "POST", rows.slice(start, start + WRITE_BATCH), "resolution=ignore-duplicates,return=minimal");
      }
    },
    async upsert<T>(table: string, conflict: string, rows: Row[], returning: string) {
      const saved: T[] = [];
      for (let start = 0; start < rows.length; start += WRITE_BATCH) {
        const response = await send(
          urlFor(table, { on_conflict: conflict, select: returning }),
          "POST",
          rows.slice(start, start + WRITE_BATCH),
          "resolution=merge-duplicates,return=representation",
        );
        saved.push(...await response.json() as T[]);
      }
      return saved;
    },
    async update(table, filters, values) {
      await send(urlFor(table, filters), "PATCH", values);
    },
    async remove(table, filters) {
      await send(urlFor(table, filters), "DELETE");
    },
    async rpc<T>(name: string, args: Row) {
      const response = await send(urlFor(`rpc/${name}`), "POST", args);
      return await response.json() as T;
    },
  };
}

/** Reads real data but only logs writes, for `npm run autopilot:dry-run`. */
export function readOnly(database: Database, log: (message: string) => void): Database {
  return {
    select: database.select,
    async insert(table, rows) { log(`would insert ${rows.length} rows into ${table}`); },
    async upsert(table, _conflict, rows) { log(`would upsert ${rows.length} rows into ${table}`); return []; },
    async update(table, _filters, values) { log(`would update ${table}: ${JSON.stringify(values).slice(0, 160)}`); },
    async remove(table) { log(`would delete old rows from ${table}`); },
    async rpc<T>(name: string, args: Row) {
      log(`would call ${name}: ${JSON.stringify(args).slice(0, 700)}`);
      return { outcome: "published", recorded: 0, retired: 0 } as T;
    },
  };
}
