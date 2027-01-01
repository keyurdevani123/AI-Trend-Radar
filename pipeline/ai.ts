import { ANSWER_SCHEMA, SYSTEM_PROMPT, findProblems, type AiAnswer } from "./profile.ts";
import { HttpError, request, sleep, type Fetch } from "./http.ts";

type Provider = { name: string; url: string; key: string; model: string };

/** Both providers speak the OpenAI chat format, so one client covers them. The first one with quota is used. */
export function providersFromEnv(env: Record<string, string | undefined>): Provider[] {
  return [
    {
      name: "gemini",
      url: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
      key: env.GEMINI_API_KEY?.trim() ?? "",
      model: env.GEMINI_MODEL?.trim() || "gemini-3.8-flash",
    },
    {
      name: "groq",
      url: "https://api.groq.com/openai/v1/chat/completions",
      key: env.GROQ_API_KEY?.trim() ?? "",
      model: env.GROQ_MODEL?.trim() || "openai/gpt-oss-120b",
    },
  ].filter((provider) => provider.key);
}

export type Description =
  | { status: "ok"; answer: AiAnswer; model: string }
  | { status: "invalid"; problems: string[] }
  /** No provider can answer for the rest of this run (quota used up, bad key, or call budget spent). */
  | { status: "unavailable" };

export type Writer = {
  readonly configured: boolean;
  readonly calls: number;
  readonly warnings: string[];
  describe(source: string): Promise<Description>;
};

type Message = { role: "system" | "user" | "assistant"; content: string };

function parseAnswer(content: unknown): AiAnswer | null {
  if (typeof content !== "string") return null;
  try {
    const value = JSON.parse(content.replace(/^\s*```(?:json)?|```\s*$/g, ""));
    const valid = value && typeof value.is_ai_tool === "boolean" && Number.isFinite(value.confidence) &&
      typeof value.listing_type === "string" && Array.isArray(value.risk_flags);
    return valid ? value : null;
  } catch {
    return null;
  }
}

export function createWriter(
  providers: Provider[],
  { fetchImpl = fetch, maxCalls, intervalMs = 6500 }: { fetchImpl?: Fetch; maxCalls: number; intervalMs?: number },
): Writer {
  const available = [...providers];
  const warnings: string[] = [];
  let calls = 0;
  let lastCallAt = 0;

  /** Returns null once every provider is out. Free tiers allow about 10 requests a minute, hence the pacing. */
  async function complete(messages: Message[]): Promise<{ content: unknown; model: string } | null> {
    while (available.length > 0 && calls < maxCalls) {
      const provider = available[0];
      const wait = lastCallAt + intervalMs - Date.now();
      if (wait > 0) await sleep(wait);
      lastCallAt = Date.now();
      calls += 1;
      try {
        const response = await request(provider.url, {
          method: "POST",
          headers: { Authorization: `Bearer ${provider.key}`, "Content-Type": "application/json" },
          body: JSON.stringify({
            model: provider.model,
            messages,
            reasoning_effort: "low",
            response_format: {
              type: "json_schema",
              json_schema: { name: "directory_entry", strict: true, schema: ANSWER_SCHEMA },
            },
          }),
        }, { fetchImpl, retries: 1, timeoutMs: 60_000 });
        const payload = await response.json() as { choices?: { message?: { content?: unknown } }[] };
        return { content: payload.choices?.[0]?.message?.content, model: provider.model };
      } catch (error) {
        // Groq reports an answer that breaks the schema as a 400; that is a bad answer, not a bad provider.
        if (error instanceof HttpError && error.status === 400 && /json_validate_failed/.test(error.detail)) {
          return { content: "", model: provider.model };
        }
        const reason = error instanceof HttpError
          ? error.status === 429 ? "free quota used up for now" : `error ${error.status} ${error.detail}`.trim()
          : "no response";
        warnings.push(`${provider.name} (${provider.model}): ${reason}`);
        available.shift();
      }
    }
    return null;
  }

  return {
    configured: providers.length > 0,
    get calls() { return calls; },
    warnings,
    async describe(source) {
      const messages: Message[] = [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user", content: `<source_text>\n${source.replace(/<\/?source_text>/gi, "")}\n</source_text>` },
      ];
      let problems = ["the answer was not valid JSON"];
      // One correction round: models usually fix a misquoted line when told exactly what failed.
      for (let round = 0; round < 2; round += 1) {
        const result = await complete(messages);
        if (!result) return { status: "unavailable" };
        const answer = parseAnswer(result.content);
        if (answer && !answer.is_ai_tool) return { status: "ok", answer, model: result.model };
        problems = answer ? findProblems(answer, source) : ["the answer was not valid JSON"];
        if (answer && problems.length === 0) return { status: "ok", answer, model: result.model };
        messages.push(
          { role: "assistant", content: typeof result.content === "string" ? result.content : "" },
          { role: "user", content: `Fix these problems and answer again with the full JSON: ${problems.join("; ")}.` },
        );
      }
      return { status: "invalid", problems };
    },
  };
}
