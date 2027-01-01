import assert from "node:assert/strict";
import test from "node:test";
import { aiFromEnv, clipToTokens, createWriter, estimateTokens, parseDuration } from "../pipeline/ai.ts";
import { AI, openSourceLicense } from "../pipeline/config.ts";
import { cleanMarkdown, createGitHub, fromRest, repositoryNameFromUrl } from "../pipeline/github.ts";
import { type AiAnswer, findProblems, isClearTemplate, repositorySource, settleCategory, SYSTEM_PROMPT, templateProfile } from "../pipeline/profile.ts";
import { assessRepository, officialWebsite } from "../pipeline/rules.ts";
import { isPublicUrl, readWebsite } from "../pipeline/website.ts";
import { answer, NOW, publicDns, README, repository } from "./helpers/fakes.ts";

const settings = { min_stars: 300 };
const verdict = (overrides: Parameters<typeof repository>[1], name = "acme/thing") =>
  assessRepository(repository(name, overrides), settings, NOW).verdict;

test("rules reject lists, courses, and unsafe or inactive projects", () => {
  assert.equal(verdict({}, "mahseema/awesome-ai-tools"), "reject");
  assert.equal(verdict({ description: "21 Lessons, Get Started Building with Generative AI" }), "reject");
  assert.equal(verdict({ description: "Leaked system prompts of popular chat assistants." }), "reject");
  assert.equal(verdict({ description: "Uncensored AI image and video generator studio." }), "reject");
  assert.equal(verdict({ github_pushed_at: "2026-01-01T00:00:00Z" }), "reject");
  assert.equal(verdict({ archived: true }), "reject");
  assert.equal(verdict({ description: "基于大语言模型的桌面智能分析工作台，支持多种行情 AI" }), "reject");
});

test("rules hold odd star patterns, defer small projects, and pass normal tools", () => {
  assert.equal(verdict({ stars: 90_000, forks: 200 }), "hold");
  assert.equal(verdict({ stars: 12_000, forks: 900, github_created_at: "2026-12-25T00:00:00Z" }), "hold");
  assert.equal(verdict({ stars: 120 }), "defer");
  assert.equal(assessRepository(repository("a/b", { stars: 120 }), settings, NOW, { launchedOnHn: true }).verdict, "pass");
  assert.equal(verdict({}), "pass");
});

test("official websites drop tracking and ignore link shorteners", () => {
  assert.equal(officialWebsite("http://www.langflow.org"), "https://www.langflow.org/");
  assert.equal(officialWebsite("https://crawl4ai.com/signin/?ref=github-about"), "https://crawl4ai.com/signin/");
  assert.equal(officialWebsite("https://amzn.to/4fqvn0D"), null);
  assert.equal(officialWebsite("javascript:alert(1)"), null);
});

test("AI text must be supported by the source", () => {
  const source = repositorySource(repository("acme/docchat"), README);
  assert.deepEqual(findProblems(answer(), source), []);
  const problems = (overrides: Parameters<typeof answer>[0]) => findProblems(answer(overrides), source).join("; ");
  assert.match(problems({ evidence: ["This quote was invented by the model.", "So was this other one here."] }), /copied exactly/);
  assert.match(problems({ limitations: "It needs 64 GB of memory to work." }), /number 64/);
  assert.match(problems({ one_liner: "The best desktop app for your own documents." }), /marketing word "best"/);
  assert.match(problems({ audience: "People who visit https://spam.example today." }), /URLs/);
  assert.match(problems({ name: "SuperBrain" }), /name must be written/);
  assert.match(problems({ use_cases: ["One only task"] }), /use_cases/);
});

test("the template quotes maintainers and only claims free use for known licences", () => {
  const profile = templateProfile(repository("acme/doc-chat"), "https://github.com/acme/doc-chat");
  assert.equal(profile.name, "Doc chat");
  assert.equal(profile.open_source_license, "MIT");
  const slogans = templateProfile(repository("dyad-sh/dyad", {
    description: "Local, open-source AI app builder for power users ✨ v0 / Bolt alternative ✨ Star if you like it!",
  }), "https://dyad.sh/");
  assert.equal(slogans.one_liner, "Local, open-source AI app builder for power users.");
  assert.doesNotMatch(slogans.description, /Star if/);
  assert.equal(openSourceLicense("AGPL-3.0-only"), "AGPL-3.0");
  assert.equal(openSourceLicense("Elastic-2.0"), null);
  assert.equal(openSourceLicense(null), null);
});

const reply = (content: unknown) => Response.json({ choices: [{ message: { content: JSON.stringify(content) } }] });
const source = `${README}\n`;

/** A writer on a simulated clock, so waits are recorded instead of slept through. */
function groq(respond: (body: any, call: number) => Response, options: { maxCalls?: number; maxMinutes?: number } = {}) {
  let now = 0;
  const bodies: any[] = [];
  const waits: number[] = [];
  const writer = createWriter(aiFromEnv({ GROQ_API_KEY: "q" }), {
    ...options,
    clock: () => now,
    wait: async (ms) => { waits.push(ms); now += ms; },
    fetchImpl: (async (_url: string, init: RequestInit) => {
      bodies.push(JSON.parse(String(init.body)));
      return respond(bodies.at(-1), bodies.length);
    }) as typeof fetch,
  });
  return { writer, bodies, waits, models: () => bodies.map((body) => body.model), advance: (ms: number) => { now += ms; } };
}
const MAIN = "openai/gpt-oss-120b";
const FALLBACK = "openai/gpt-oss-20b";
const quotaGone = () => new Response("daily limit", { status: 429, headers: { "retry-after": "3000" } });

test("the AI client uses the 120B model first and can be reconfigured", () => {
  assert.deepEqual(aiFromEnv({ GROQ_API_KEY: " q ", GROQ_MODEL: "" }), { key: "q", models: [MAIN, FALLBACK] });
  assert.deepEqual(aiFromEnv({ GROQ_MODEL: FALLBACK }).models, [FALLBACK]);
  assert.equal(createWriter(aiFromEnv({})).configured, false);
});

test("the AI client corrects one bad answer with the exact problem", async () => {
  const ai = groq((_body, call) => reply(call === 1 ? answer({ limitations: "Needs 99 GB of memory to run well." }) : answer()));
  assert.equal((await ai.writer.describe(source)).status, "ok");
  assert.match(ai.bodies[1].messages.at(-1).content, /number 99/);
  assert.deepEqual(ai.models(), [MAIN, MAIN]);
});

test("the fallback model takes over for good when the main quota ends", async () => {
  const ai = groq((body) => (body.model === MAIN ? quotaGone() : reply(answer())));
  const first = await ai.writer.describe(source);
  assert.equal(first.status === "ok" && first.model, FALLBACK);
  ai.advance(600_000);
  await ai.writer.describe(source);
  assert.deepEqual(ai.models(), [MAIN, FALLBACK, FALLBACK]);
  assert.deepEqual(ai.writer.warnings, [`${MAIN}: free quota used up for now`]);
});

test("the main model returns after an outage, and a rejected key stops everything", async () => {
  const outage = groq((_body, call) => (call === 1 ? new Response("down", { status: 500 }) : reply(answer())));
  await outage.writer.describe(source);
  outage.advance(121_000);
  await outage.writer.describe(source);
  assert.deepEqual(outage.models(), [MAIN, FALLBACK, MAIN]);

  const badKey = groq(() => new Response("invalid key", { status: 401 }));
  assert.equal((await badKey.writer.describe(source)).status, "unavailable");
  assert.equal(badKey.bodies.length, 1);
});

test("the AI client waits for the token allowance and stops at its budgets", async () => {
  const headers = { "x-ratelimit-remaining-tokens": "3000", "x-ratelimit-reset-tokens": "37.5s" };
  const paced = groq(() => Response.json({ choices: [{ message: { content: JSON.stringify(answer()) } }] }, { headers }));
  await paced.writer.describe(source);
  await paced.writer.describe(source);
  assert.deepEqual(paced.waits, [37_500]);

  const few = groq(() => reply(answer()), { maxCalls: 1 });
  assert.equal((await few.writer.describe(source)).status, "ok");
  assert.equal((await few.writer.describe(source)).status, "unavailable");

  const brief = groq(() => reply(answer()), { maxMinutes: 1 });
  await brief.writer.describe(source);
  brief.advance(61_000);
  assert.equal((await brief.writer.describe(source)).status, "unavailable");
});

test("one unusable page does not take a model out of service", async () => {
  const ai = groq((_body, call) => (call <= 2 ? new Response("too large", { status: 413 }) : reply(answer())));
  assert.equal((await ai.writer.describe(source)).status, "invalid");
  assert.equal((await ai.writer.describe(source)).status, "ok");
  assert.deepEqual(ai.models(), [MAIN, MAIN, MAIN]);
});

test("every request fits in the free per-minute allowance, in any language", () => {
  for (const text of ["word ".repeat(5000), "\u6587".repeat(6000), "mixed \u6587\u5b57 ".repeat(900)]) {
    const clipped = clipToTokens(text, AI.maxSourceTokens);
    assert.ok(text.startsWith(clipped) && clipped.length > 1000);
    assert.ok(estimateTokens(clipped) <= AI.maxSourceTokens);
  }
  // The correction round also carries the previous answer, which is at most maxOutputTokens long.
  assert.ok(AI.maxSourceTokens + AI.schemaTokens + estimateTokens(SYSTEM_PROMPT) + AI.maxOutputTokens < 8000 - 1000);
  assert.equal(parseDuration("2m59.56s"), 179_560);
  assert.equal(parseDuration("120ms"), 120);
  assert.equal(parseDuration(null), 0);
});

test("submitted websites can never point at private networks", async () => {
  const check = (url: string, address = "93.184.216.34") => isPublicUrl(new URL(url), async () => [address]);
  assert.equal(await check("https://example.com"), true);
  assert.equal(await check("http://example.com"), false);
  assert.equal(await check("https://127.0.0.1"), false);
  assert.equal(await check("https://[::1]"), false);
  assert.equal(await check("https://example.com:8443"), false);
  for (const address of ["10.0.0.5", "169.254.169.254", "192.168.1.1", "::1", "fd00::1", "::ffff:10.0.0.1"]) {
    assert.equal(await check("https://rebind.example", address), false, address);
  }
  const seen: string[] = [];
  const page = await readWebsite("https://start.example", {
    resolve: async (host) => [host === "start.example" ? "93.184.216.34" : "169.254.169.254"],
    fetchImpl: (async (url: URL) => {
      seen.push(url.hostname);
      return new Response(null, { status: 302, headers: { location: "https://metadata.example/" } });
    }) as unknown as typeof fetch,
  });
  assert.equal(page.status, "gone");
  assert.deepEqual(seen, ["start.example"]);
});

test("website text excludes scripts and markup", async () => {
  const page = await readWebsite("https://site.example", {
    resolve: publicDns,
    fetchImpl: (async () => new Response(
      "<title>My &amp; Tool</title><script>steal()</script><body><h1>Write emails</h1></body>",
      { headers: { "content-type": "text/html; charset=utf-8" } },
    )) as typeof fetch,
  });
  assert.deepEqual(page, { status: "ok", url: "https://site.example/", title: "My & Tool", text: "My & Tool Write emails" });
});

test("GitHub batches repositories and treats missing ones as gone", async () => {
  let calls = 0;
  const github = createGitHub("token", (async () => {
    calls += 1;
    return Response.json({
      data: {
        r0: { nameWithOwner: "acme/app", url: "https://github.com/acme/app", description: "App", stargazerCount: 5, forkCount: 1, isArchived: false, isFork: false },
        r1: null,
      },
      errors: [{ type: "NOT_FOUND", message: "missing" }],
    });
  }) as typeof fetch);
  const result = await github.repositories(["acme/app", "acme/gone"]);
  assert.equal(calls, 1);
  assert.equal(result.get("acme/app")?.stars, 5);
  assert.equal(result.get("acme/gone"), null);
});

test("GitHub payloads and links are validated", () => {
  assert.equal(repositoryNameFromUrl("https://github.com/owner/repo.git"), "owner/repo");
  assert.equal(repositoryNameFromUrl("https://github.com.attacker.test/owner/repo"), null);
  assert.equal(repositoryNameFromUrl("https://github.com/features/copilot"), null);
  assert.equal(fromRest({ html_url: "https://github.com/a/b", full_name: "x/y" }), null);
  assert.equal(cleanMarkdown("# Hi ![badge](x)\n<b>Use</b> [docs](https://a.b)\n```js\ncode\n```"), "Hi\nUse docs");
});

test("without AI, only a plain one-liner with one obvious category may publish", () => {
  const clear = (description: string, topics: string[] = []) =>
    isClearTemplate(templateProfile(repository("acme/thing", { description, topics }), "https://github.com/acme/thing"));
  assert.equal(clear("Open-source AI agent for web automation in your browser."), true);
  // Slogans, category only visible in topics, and several competing categories all wait.
  assert.equal(clear("why use many token when few token do trick for agents"), false);
  assert.equal(clear("LocalAI is the open-source AI engine for everyone to use.", ["video", "tts"]), false);
  assert.equal(clear("The world's most flexible commerce platform for agents."), false);
  assert.equal(clear("AI platform with RAG search, voice chat and video editing in one app."), false);
});

test("the stated job corrects an overused category", () => {
  const settle = (job: string, category: AiAnswer["category"] = "ai-agents") => settleCategory({ job, category });
  assert.equal(settle("convert business questions into SQL and dashboards"), "data-analytics");
  assert.equal(settle("remake viral social videos"), "video");
  assert.equal(settle("handle conversations and automate tasks"), "ai-agents");
  assert.equal(settle("turn videos into code"), "ai-agents");
  assert.equal(settle("control a computer and write code", "automation"), "automation");
});

test("quotes may differ in spacing and final punctuation, but not in words", () => {
  const page = `${README} It is <b>a home for documents</b> : private and fast, built to run offline.`;
  const check = (quote: string) => findProblems(answer({ evidence: ["DocChat is a desktop app for private document chat.", quote] }), page);
  assert.deepEqual(check("private and fast, built to run offline..."), []);
  assert.deepEqual(check("a home for documents</b>: private and fast"), []);
  assert.match(check("private and quick, built to run offline").join(), /2 quotes/);
  assert.equal(cleanMarkdown("[a home](https://x.test) , and <b>more</b> ."), "a home, and more.");
});
