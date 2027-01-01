import assert from "node:assert/strict";
import test from "node:test";
import { createWriter, providersFromEnv } from "../pipeline/ai.ts";
import { cleanMarkdown, createGitHub, fromRest, repositoryNameFromUrl } from "../pipeline/github.ts";
import { findProblems, isClearTemplate, openSourceLicense, repositorySource, templateProfile } from "../pipeline/profile.ts";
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

test("the AI client corrects one bad answer and switches provider when a quota ends", async () => {
  const requests: { host: string; body: any }[] = [];
  const providers = providersFromEnv({ GEMINI_API_KEY: "g", GROQ_API_KEY: "q" });
  assert.deepEqual(providers.map((provider) => provider.name), ["gemini", "groq"]);
  const writer = createWriter(providers, {
    maxCalls: 10, intervalMs: 0,
    fetchImpl: (async (input: string, init: RequestInit) => {
      const host = new URL(input).hostname;
      requests.push({ host, body: JSON.parse(String(init.body)) });
      if (host.includes("google")) return new Response("quota", { status: 400 });
      return reply(requests.length === 2 ? answer({ limitations: "Needs 99 GB of memory to run well." }) : answer());
    }) as typeof fetch,
  });
  const result = await writer.describe(source);
  assert.equal(result.status, "ok");
  assert.deepEqual(requests.map((item) => item.host.includes("groq")), [false, true, true]);
  assert.match(requests[2].body.messages.at(-1).content, /number 99/);
  assert.equal(writer.warnings.length, 1);
});

test("the AI client reports unavailable once its call budget is spent", async () => {
  const writer = createWriter(providersFromEnv({ GROQ_API_KEY: "q" }), {
    maxCalls: 1, intervalMs: 0, fetchImpl: (async () => reply(answer())) as typeof fetch,
  });
  assert.equal((await writer.describe(source)).status, "ok");
  assert.equal((await writer.describe(source)).status, "unavailable");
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
