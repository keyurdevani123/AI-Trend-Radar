import type { Tool } from "./catalog.ts";

const DAY_MS = 86_400_000;
/** Small repositories double easily, so growth is measured against at least this many stars. */
const BASELINE_FLOOR = 1000;
const MINIMUM_GAIN = 10;
/** Growth is hidden when collection has stopped, rather than shown as if it were current. */
const MAX_AGE_DAYS = 3;

const LAUNCH_WINDOW_DAYS = 365;

export type ListName = "new" | "popular" | "rising";
export const LIST_NAMES: ListName[] = ["new", "popular", "rising"];

export function newestTools(tools: Tool[]): Tool[] {
  return [...tools].sort((left, right) => right.addedAt.localeCompare(left.addedAt) || left.name.localeCompare(right.name));
}

export function popularTools(tools: Tool[]): Tool[] {
  return tools.filter((tool) => tool.signals).sort((left, right) => right.signals!.stars - left.signals!.stars);
}

export function growthRate(tool: Pick<Tool, "signals">): number {
  const { stars = 0, starsGained = 0 } = tool.signals ?? {};
  return (starsGained ?? 0) / Math.max(stars - (starsGained ?? 0), BASELINE_FLOOR);
}

export function risingTools(tools: Tool[], now: Date): Tool[] {
  return tools
    .filter((tool) => (tool.signals?.starsGained ?? 0) >= MINIMUM_GAIN &&
      now.getTime() - Date.parse(tool.signals!.measuredAt) <= MAX_AGE_DAYS * DAY_MS)
    .sort((left, right) => growthRate(right) - growthRate(left));
}

/** Average stars a day since the repository was created. Null when its age is unknown or over a year. */
export function launchRate(tool: Pick<Tool, "signals" | "repo">): number | null {
  if (!tool.signals || !tool.repo?.createdAt) return null;
  const days = Math.max((Date.parse(tool.signals.measuredAt) - Date.parse(tool.repo.createdAt)) / DAY_MS, 1);
  return days <= LAUNCH_WINDOW_DAYS ? tool.signals.stars / days : null;
}

export type RankedList<T = Tool> = {
  name: ListName;
  title: string;
  description: string;
  empty: string;
  /** What the highlighted figure means. `launch` stands in for `growth` until a week of history exists. */
  measure: "added" | "stars" | "growth" | "launch";
  tools: T[];
};

export function rankedList(name: ListName, tools: Tool[], now: Date): RankedList {
  if (name === "new") {
    return { name, title: "New", description: "Latest additions to this directory", empty: "The first listings are on their way.", measure: "added", tools: newestTools(tools) };
  }
  if (name === "popular") {
    return { name, title: "Popular", description: "Most GitHub stars", empty: "Star counts appear after the next scheduled check.", measure: "stars", tools: popularTools(tools) };
  }
  const rising = { name, title: "Rising", empty: "Growth appears once a week of star history is recorded." };
  const growing = risingTools(tools, now);
  if (growing.length > 0) return { ...rising, description: "Fastest star growth in about 7 days", measure: "growth", tools: growing };
  return {
    ...rising,
    description: "Stars per day since launch, under a year old",
    measure: "launch",
    tools: tools.filter((tool) => launchRate(tool) !== null).sort((left, right) => launchRate(right)! - launchRate(left)!),
  };
}

const COMMON_TOPICS = /^(ai|llms?|agents?|ai-agents?|ai-tools?|generative-ai|genai|artificial-intelligence|machine-learning|deep-learning|open-?source|python|typescript|javascript|rust|go|java|react|nextjs|openai|chatgpt|gpt|claude|gemini|anthropic|deepseek|hacktoberfest)$/;

/** Topics that say something about the tool, without the ones nearly every AI project uses. */
export const usefulTopics = (tool: Pick<Tool, "repo">) => (tool.repo?.topics ?? []).filter((topic) => !COMMON_TOPICS.test(topic));

const taskWords = (tool: Tool) => new Set(
  `${tool.oneLiner} ${tool.useCases.join(" ")} ${usefulTopics(tool).join(" ")}`.toLowerCase().match(/[a-z0-9]{3,}/g) ?? [],
);

/** Tools that do a similar job. Words few other tools use ("voice", "android") count far more than common ones. */
export function relatedTools(tool: Tool, tools: Tool[], count = 3): Tool[] {
  const vocabulary = new Map(tools.map((item) => [item.slug, taskWords(item)]));
  const usedBy = new Map<string, number>();
  for (const words of vocabulary.values()) for (const word of words) usedBy.set(word, (usedBy.get(word) ?? 0) + 1);
  const own = vocabulary.get(tool.slug) ?? taskWords(tool);
  const score = (other: Tool) => [...vocabulary.get(other.slug)!]
    .filter((word) => own.has(word))
    .reduce((total, word) => total + Math.log(tools.length / usedBy.get(word)!), other.category === tool.category ? 2 : 0);
  return tools
    .filter((other) => other.slug !== tool.slug)
    .map((other) => ({ other, score: score(other) }))
    .filter((item) => item.score >= 2)
    .sort((left, right) => right.score - left.score || (right.other.signals?.stars ?? 0) - (left.other.signals?.stars ?? 0))
    .slice(0, count)
    .map(({ other }) => other);
}
