export type Fetch = typeof fetch;

export class HttpError extends Error {
  readonly status: number;
  readonly detail: string;
  readonly retryAfterMs: number;

  constructor(status: number, path: string, detail: string, retryAfterMs = 0) {
    super(`Request failed (${status}) for ${path}${detail ? `: ${detail}` : ""}`);
    this.status = status;
    this.detail = detail;
    this.retryAfterMs = retryAfterMs;
  }
}

const MAX_WAIT_MS = 60_000;

export const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function waitTime(response: Response, attempt: number): number {
  const retryAfter = Number(response.headers.get("retry-after"));
  if (retryAfter > 0) return Math.min(retryAfter * 1000, MAX_WAIT_MS);
  const resetAt = Number(response.headers.get("x-ratelimit-reset"));
  if (response.headers.get("x-ratelimit-remaining") === "0" && resetAt > 0) {
    return Math.min(Math.max(resetAt * 1000 - Date.now(), 1000), MAX_WAIT_MS);
  }
  return 1000 * 2 ** attempt;
}

/** Retries rate limits and gateway errors. Network failures are retried for reads only. */
export async function request(
  url: string | URL,
  init: RequestInit = {},
  { fetchImpl = fetch, retries = 3, timeoutMs = 20_000 }: { fetchImpl?: Fetch; retries?: number; timeoutMs?: number } = {},
): Promise<Response> {
  const isRead = !init.method || init.method === "GET";
  for (let attempt = 0; ; attempt += 1) {
    let response: Response;
    try {
      response = await fetchImpl(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
    } catch (error) {
      if (!isRead || attempt >= retries) throw error;
      await sleep(1000 * 2 ** attempt);
      continue;
    }
    if (response.ok) return response;
    const rateLimited = response.status === 429 ||
      (response.status === 403 && response.headers.get("x-ratelimit-remaining") === "0");
    const retryable = rateLimited || [502, 503, 504].includes(response.status);
    const delay = waitTime(response, attempt);
    if (!retryable || attempt >= retries) {
      const detail = (await response.text().catch(() => "")).slice(0, 300);
      throw new HttpError(response.status, new URL(url).pathname, detail, delay);
    }
    await response.body?.cancel();
    await sleep(delay);
  }
}
