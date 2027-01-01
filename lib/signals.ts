import type { Tool } from "./catalog.ts";

const DAY_MS = 86_400_000;
/** Small repositories double easily, so growth is measured against at least this many stars. */
const BASELINE_FLOOR = 1000;
const MINIMUM_GAIN = 10;
/** Growth is hidden when collection has stopped, rather than shown as if it were current. */
const MAX_AGE_DAYS = 3;

export type ListName = "new" | "popular" | "rising";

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

export function relatedTools(tool: Tool, tools: Tool[], count = 3): Tool[] {
  const words = new Set(tool.useCases.join(" ").toLowerCase().match(/[a-z]{4,}/g) ?? []);
  const overlap = (other: Tool) => (other.useCases.join(" ").toLowerCase().match(/[a-z]{4,}/g) ?? []).filter((word) => words.has(word)).length;
  return tools
    .filter((other) => other.slug !== tool.slug && other.category === tool.category)
    .sort((left, right) => overlap(right) - overlap(left) || (right.signals?.stars ?? 0) - (left.signals?.stars ?? 0))
    .slice(0, count);
}
