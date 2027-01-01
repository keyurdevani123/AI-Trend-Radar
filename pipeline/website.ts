import { lookup } from "node:dns/promises";
import { BlockList, isIP } from "node:net";
import type { Fetch } from "./http.ts";

const blocked = new BlockList();
for (const [address, prefix] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16],
  ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["224.0.0.0", 3],
] as const) blocked.addSubnet(address, prefix, "ipv4");

export type Resolve = (host: string) => Promise<string[]>;
const resolveHost: Resolve = async (host) => (await lookup(host, { all: true })).map((entry) => entry.address);

/** Submitted links come from strangers, so only public internet addresses are ever contacted. */
export async function isPublicUrl(url: URL, resolve: Resolve = resolveHost): Promise<boolean> {
  if (url.protocol !== "https:" || url.username || url.password || (url.port && url.port !== "443")) return false;
  if (isIP(url.hostname.replace(/^\[|\]$/g, "")) || !url.hostname.includes(".")) return false;
  try {
    const addresses = await resolve(url.hostname);
    return addresses.length > 0 && addresses.every((address) =>
      isIP(address) === 4
        ? !blocked.check(address, "ipv4")
        // Only global unicast IPv6 (2000::/3) is public; this also excludes mapped and local ranges.
        : /^[23]/.test(address));
  } catch {
    return false;
  }
}

export type Page =
  | { status: "ok"; url: string; title: string; text: string }
  /** gone: the address does not exist. blocked: it exists but refuses or fails automated visits. */
  | { status: "gone" | "blocked" };

const MAX_BYTES = 600_000;

async function readLimited(response: Response): Promise<string> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = response.body?.getReader();
  while (reader && size < MAX_BYTES) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    size += value.byteLength;
  }
  await reader?.cancel().catch(() => undefined);
  return Buffer.concat(chunks).subarray(0, MAX_BYTES).toString("utf8");
}

const decode = (value: string) => value
  .replace(/&nbsp;/g, " ").replace(/&(#39|apos|rsquo);/g, "'").replace(/&quot;/g, "\"")
  .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();

export async function readWebsite(
  address: string,
  { fetchImpl = fetch, resolve = resolveHost }: { fetchImpl?: Fetch; resolve?: Resolve } = {},
): Promise<Page> {
  let url: URL;
  try {
    url = new URL(address.replace(/^http:/i, "https:"));
  } catch {
    return { status: "gone" };
  }
  try {
    for (let hop = 0; hop < 4; hop += 1) {
      if (!await isPublicUrl(url, resolve)) return { status: "gone" };
      const response = await fetchImpl(url, {
        redirect: "manual",
        headers: { "User-Agent": "ai-trend-radar link checker", Accept: "text/html" },
        signal: AbortSignal.timeout(12_000),
      });
      const location = response.headers.get("location");
      if (response.status >= 300 && response.status < 400 && location) {
        await response.body?.cancel();
        url = new URL(location, url);
        continue;
      }
      if (response.status === 404 || response.status === 410) return { status: "gone" };
      if (!response.ok || !/text\/html/i.test(response.headers.get("content-type") ?? "")) return { status: "blocked" };
      const html = await readLimited(response);
      const title = decode(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "");
      const meta = decode(html.match(/<meta[^>]+name=["']description["'][^>]*content=(["'])([\s\S]*?)\1/i)?.[2] ?? "");
      const body = decode(html
        .replace(/<(script|style|noscript|svg|template|head)\b[\s\S]*?<\/\1>/gi, " ")
        .replace(/<[^>]+>/g, " "));
      return { status: "ok", url: url.href, title, text: [meta, body].filter(Boolean).join("\n") };
    }
    return { status: "blocked" };
  } catch {
    return { status: "blocked" };
  }
}
