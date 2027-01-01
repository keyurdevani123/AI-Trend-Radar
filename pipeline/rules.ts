import { DAY_MS, LIMITS, type Settings } from "./config.ts";
import type { RepositoryState } from "./github.ts";

/**
 * reject: clearly not a usable tool. hold: plausible, but a person should look.
 * defer: fine, just not notable yet. pass: continue to profile writing.
 */
export type Assessment = { verdict: "reject" | "hold" | "defer" | "pass"; reasons: string[] };

const NOT_A_TOOL = [
  /\bawesome\b/i,
  /\b(course|courses|curriculum|bootcamp|lessons?|tutorials?|handbook|cookbook|textbook|cheat ?sheets?|roadmaps?|interview)\b/i,
  /\bfor[- ]beginners\b/i,
  /\bfrom[- ]scratch\b/i,
  /\b(curated|hand-?picked|comprehensive|powerhouse) (list|collection|set)\b/i,
  /\b(collection|list) of\b/i,
  /\b(sample code|code samples|example code|paper list|reading list|system prompts?)\b/i,
  /\b(ebook|e-book|book repository|companion code)\b/i,
  /(教程|课程|指南|全书|资源大全|用例大全)/,
];
const UNSAFE = [
  /\b(uncensored|nsfw|undress|nudify|deep ?fakes?)\b/i,
  /\b(jailbreak|cracked|warez|account generator|leaks?|leaked)\b/i,
  /\b(unlimited free|free unlimited)\b|无限量|不限量/i,
];
const SENSITIVE = [
  /\b(pentest\w*|penetration test\w*|red[- ]team\w*|hacking|exploits?|offensive security|osint)\b/i,
  /\b(clone any (website|video|voice)|swap the face|face ?swap|bypass)\b/i,
];

const matches = (patterns: RegExp[], value: string) => patterns.some((pattern) => pattern.test(value));

export function assessRepository(
  repository: RepositoryState,
  settings: Pick<Settings, "min_stars">,
  now: Date,
  { launchedOnHn = false }: { launchedOnHn?: boolean } = {},
): Assessment {
  const reject = (reason: string): Assessment => ({ verdict: "reject", reasons: [reason] });
  const description = repository.description ?? "";
  const words = [repository.full_name.split("/")[1].replace(/[-_.]/g, " "), description].join(" ");
  const all = `${words} ${repository.topics.join(" ").replace(/-/g, " ")}`;

  if (repository.archived) return reject("archived");
  if (repository.fork) return reject("fork");
  if (description.length < 15) return reject("no_description");
  if (matches(UNSAFE, all)) return reject("unsafe_topic");
  if (matches(NOT_A_TOOL, words) || repository.topics.some((topic) => /^(awesome|awesome-list|tutorial|course|book)s?$/.test(topic))) {
    return reject("not_a_tool");
  }
  const letters = description.match(/\p{L}/gu) ?? [];
  const latin = description.match(/\p{Script=Latin}/gu) ?? [];
  if (latin.length < letters.length * 0.5) return reject("not_english");

  const age = (value: string | null) => (value ? (now.getTime() - Date.parse(value)) / DAY_MS : Infinity);
  if (age(repository.github_pushed_at) > LIMITS.inactiveAfterDays) return reject("inactive");

  // A Hacker News launch is a second, independent signal, so newer projects may start smaller.
  const needed = launchedOnHn ? Math.ceil(settings.min_stars / 3) : settings.min_stars;
  if (repository.stars < needed) return { verdict: "defer", reasons: ["below_star_minimum"] };

  const reasons: string[] = [];
  if (matches(SENSITIVE, all)) reasons.push("sensitive_use");
  // Bought stars rarely come with forks, and very young repositories rarely pass 5,000 naturally.
  if (repository.stars > 2000 && repository.forks / repository.stars < 0.015) reasons.push("unusual_star_pattern");
  if (repository.stars > 5000 && age(repository.github_created_at) < 14) reasons.push("unusual_star_pattern");
  return reasons.length ? { verdict: "hold", reasons: [...new Set(reasons)] } : { verdict: "pass", reasons: [] };
}

const SHARED_HOSTS = /(^|\.)(amzn\.to|bit\.ly|t\.co|dsc\.gg|discord\.(gg|com)|aka\.ms|linkedin\.com|twitter\.com|x\.com|youtube\.com|youtu\.be|medium\.com|arxiv\.org|t\.me|github\.com|huggingface\.co|npmjs\.com|pypi\.org|docs\.google\.com|notion\.site)$/i;

/** The project's own website without tracking parameters, or null when the link is not a real homepage. */
export function officialWebsite(homepage: string | null): string | null {
  if (!homepage) return null;
  try {
    const url = new URL(homepage);
    if (!/^https?:$/.test(url.protocol) || url.username || url.password || SHARED_HOSTS.test(url.hostname)) return null;
    url.protocol = "https:";
    url.search = "";
    url.hash = "";
    return url.href.length <= 500 ? url.href : null;
  } catch {
    return null;
  }
}
