import Link from "next/link";
import type { Tool } from "@/lib/catalog";
import { formatCount, formatDate, formatGain, formatPercent } from "@/lib/format";
import { growthRate, newestTools, popularTools, risingTools, type ListName } from "@/lib/signals";

export const LISTS: Record<ListName, { title: string; description: string; empty: string }> = {
  new: { title: "New", description: "Latest additions to this directory", empty: "The first listings are on their way." },
  popular: { title: "Popular", description: "Most GitHub stars", empty: "Star counts appear after the next scheduled check." },
  rising: { title: "Rising", description: "Fastest star growth in about 7 days", empty: "Growth appears once a week of star history is recorded." },
};

export function toolsFor(list: ListName, tools: Tool[]): Tool[] {
  if (list === "new") return newestTools(tools);
  return list === "popular" ? popularTools(tools) : risingTools(tools, new Date());
}

function Figure({ list, tool }: { list: ListName; tool: Tool }) {
  if (list === "new" || !tool.signals) return <time dateTime={tool.addedAt}>{formatDate(tool.addedAt)}</time>;
  if (list === "popular") return <span>★ {formatCount(tool.signals.stars)}<span className="sr-only"> stars</span></span>;
  return (
    <span className="gain">
      {formatPercent(growthRate(tool))}
      <small>{formatGain(tool.signals.starsGained ?? 0)} ★<span className="sr-only"> in {tool.signals.gainedOverDays} days</span></small>
    </span>
  );
}

/** One ranked column on the home page. */
export function SignalList({ list, tools }: { list: ListName; tools: Tool[] }) {
  const { title, description, empty } = LISTS[list];
  const items = toolsFor(list, tools).slice(0, 5);
  return (
    <section className="signal-list" aria-labelledby={`list-${list}`}>
      <header>
        <h3 id={`list-${list}`}>{title}</h3>
        <p>{description}</p>
      </header>
      {items.length > 0 ? (
        <ol>
          {items.map((tool) => (
            <li key={tool.slug}>
              <Link href={`/tools/${tool.slug}`}>
                <span className="signal-list-name">{tool.name}<small>{tool.category}</small></span>
                <Figure list={list} tool={tool} />
              </Link>
            </li>
          ))}
        </ol>
      ) : <p className="signal-list-empty">{empty}</p>}
      {items.length > 0 && <Link className="text-link" href={`/track#${list}`}>See all {title.toLowerCase()} <span aria-hidden="true">→</span></Link>}
    </section>
  );
}
