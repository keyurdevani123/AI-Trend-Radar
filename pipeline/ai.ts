import { AI, LIMITS } from "./config.ts";
import { HttpError, request, sleep, type Fetch } from "./http.ts";
import { ANSWER_SCHEMA, SYSTEM_PROMPT, findProblems, type AiAnswer } from "./profile.ts";

/** One Groq key serves every model. They are tried in order, so the first is the main model. */
export type AiConfig = { key: string; models: string[] };

export function aiFromEnv(env: Record<string, string | undefined>): AiConfig {
  const models = [env.GROQ_MODEL?.trim() || AI.model, env.GROQ_FALLBACK_MODEL?.trim() || AI.fallbackModel];
  return { key: env.GROQ_API_KEY?.trim() ?? "", models: [...new Set(models)] };
}

export type Description =
  | { status: "ok"; answer: AiAnswer; model: string }
  | { status: "invalid"; problems: string[] }
  /** No model can answer for now (quota used up, bad key, or the run's AI budget is spent). */
  | { status: "unavailable" };

export type Writer = {
  readonly configured: boolean;
  readonly calls: number;
  readonly warnings: string[];
  describe(source: string): Promise<Description>;
};

type Message = { role: "system" | "user" | "assistant"; content: string };

type Model = {
  name: string;
  /** Skipped until this time. Infinity means for the rest of the run. */
  pausedUntil: number;
  nextCallAt: number;
  tokensLeft: number;
  tokensResetAt: number;
};

const OTHER_SCRIPTS = /[^\u0000-\u024f]/g;

/** A deliberately high guess: about 3.5 Latin characters per token, and one token per character elsewhere. */
export function estimateTokens(text: string): number {
  const others = text.match(OTHER_SCRIPTS)?.length ?? 0;
  return Math.ceil((text.length - others) / 3.5) + others;
}

/** Keeps one long source from exceeding the free per-minute allowance, which would fail every attempt. */
export function clipToTokens(text: string, limit: number): string {
  let clipped = text;
  for (let size = estimateTokens(clipped); size > limit; size = estimateTokens(clipped)) {
    clipped = clipped.slice(0, Math.floor(clipped.length * Math.min(limit / size, 0.98)));
  }
  return clipped;
}

/** Reads Groq's reset format, e.g. "7.66s", "2m59.56s", or "120ms". */
export function parseDuration(value: string | null): number {
  const units: Record<string, number> = { ms: 1, s: 1000, m: 60_000, h: 3_600_000 };
  return [...(value ?? "").matchAll(/([\d.]+)(ms|s|m|h)/g)]
    .reduce((total, [, amount, unit]) => total + Number(amount) * units[unit], 0);
}

function parseAnswer(content: string): AiAnswer | null {
  try {
    const value = JSON.parse(content);
    const valid = value && typeof value.is_ai_tool === "boolean" && Number.isFinite(value.confidence) &&
      typeof value.listing_type === "string" && Array.isArray(value.risk_flags);
    return valid ? value : null;
  } catch {
    return null;
  }
}

export function createWriter({ key, models: names }: AiConfig, {
  fetchImpl = fetch, maxCalls = LIMITS.aiCallsPerRun, maxMinutes = LIMITS.aiMinutesPerRun,
  intervalMs = AI.intervalMs, clock = Date.now, wait = sleep,
}: {
  fetchImpl?: Fetch; maxCalls?: number; maxMinutes?: number; intervalMs?: number;
  clock?: () => number; wait?: (ms: number) => Promise<void>;
} = {}): Writer {
  const models: Model[] = names.map((name) => ({
    name, pausedUntil: 0, nextCallAt: 0, tokensLeft: Infinity, tokensResetAt: 0,
  }));
  const warnings: string[] = [];
  let calls = 0;
  let deadline: number | null = null;

  /** Waits for the minute's token allowance instead of sending a request that would be refused. */
  async function waitForTurn(model: Model, messages: Message[]) {
    const needed = AI.maxOutputTokens + AI.schemaTokens +
      messages.reduce((total, message) => total + estimateTokens(message.content), 0);
    const tokensReadyAt = model.tokensLeft < needed ? model.tokensResetAt : 0;
    const delay = Math.max(model.nextCallAt, tokensReadyAt) - clock();
    if (delay > 0) await wait(delay);
    model.nextCallAt = clock() + intervalMs;
  }

  function noteLimits(model: Model, headers: Headers) {
    const left = headers.get("x-ratelimit-remaining-tokens");
    model.tokensLeft = left === null ? Infinity : Number(left);
    model.tokensResetAt = clock() + parseDuration(headers.get("x-ratelimit-reset-tokens"));
  }

  /** Decides how long a failing model sits out, so one hiccup does not demote the main model for the whole run. */
  function pause(model: Model, error: unknown) {
    const status = error instanceof HttpError ? error.status : 0;
    const temporary = status === 0 || status >= 500;
    const until = temporary ? clock() + AI.cooldownMs : Infinity;
    const reason = status === 429 ? "free quota used up for now"
      : error instanceof HttpError ? `error ${status} ${error.detail}`.trim() : "no response";
    const warning = `${model.name}: ${reason}`;
    if (!warnings.includes(warning)) warnings.push(warning);
    // All models share the key, so a rejected key ends AI work at once.
    for (const item of status === 401 ? models : [model]) item.pausedUntil = until;
  }

  async function complete(messages: Message[]): Promise<{ content: string; model: string } | null> {
    deadline ??= clock() + maxMinutes * 60_000;
    while (calls < maxCalls && clock() < deadline) {
      const model = models.find((item) => item.pausedUntil <= clock());
      if (!model) return null;
      await waitForTurn(model, messages);
      calls += 1;
      try {
        const response = await request(AI.url, {
          method: "POST",
          headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
          body: JSON.stringify({
            model: model.name,
            messages,
            temperature: 0.2,
            reasoning_effort: "low",
            include_reasoning: false,
            max_completion_tokens: AI.maxOutputTokens,
            response_format: {
              type: "json_schema",
              json_schema: { name: "directory_entry", strict: true, schema: ANSWER_SCHEMA },
            },
          }),
        }, { fetchImpl, retries: 1, timeoutMs: 60_000 });
        noteLimits(model, response.headers);
        const payload = await response.json() as { choices?: { message?: { content?: unknown } }[] };
        const content = payload.choices?.[0]?.message?.content;
        return { content: typeof content === "string" ? content : "", model: model.name };
      } catch (error) {
        // Groq reports an answer that breaks the schema as a 400, and an oversized page as a 413.
        // Both are about this one project, so the model stays in use.
        if (error instanceof HttpError &&
          (error.status === 413 || (error.status === 400 && /json_validate_failed/.test(error.detail)))) {
          return { content: "", model: model.name };
        }
        pause(model, error);
      }
    }
    return null;
  }

  return {
    configured: key !== "",
    get calls() { return calls; },
    warnings,
    async describe(fullSource) {
      if (!key) return { status: "unavailable" };
      const source = clipToTokens(fullSource.replace(/<\/?source_text>/gi, ""), AI.maxSourceTokens);
      // The fixed instructions come first so Groq can cache them; cached tokens do not count towards the limits.
      const messages: Message[] = [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user", content: `<source_text>\n${source}\n</source_text>` },
      ];
      let problems: string[] = [];
      // One correction round: models usually fix a misquoted line when told exactly what failed.
      for (let round = 0; round < 2; round += 1) {
        const result = await complete(messages);
        if (!result) return { status: "unavailable" };
        const answer = parseAnswer(result.content);
        if (answer && !answer.is_ai_tool) return { status: "ok", answer, model: result.model };
        problems = answer ? findProblems(answer, source) : ["the answer was not complete, valid JSON"];
        if (answer && problems.length === 0) return { status: "ok", answer, model: result.model };
        if (result.content) messages.push({ role: "assistant", content: result.content });
        messages.push({ role: "user", content: `Fix these problems and answer again with the full JSON: ${problems.join("; ")}.` });
      }
      return { status: "invalid", problems };
    },
  };
}
