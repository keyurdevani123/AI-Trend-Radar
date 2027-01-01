import Link from "next/link";
import { ToolIcon } from "@/components/ToolIcon";
import type { Tool } from "@/lib/catalog";
import { formatAge, formatCount, formatGain, formatPercent } from "@/lib/format";
import { growthRate, launchRate, type RankedList } from "@/lib/signals";

function Figure({ measure, tool }: { measure: RankedList["measure"]; tool: Tool }) {
  if (measure === "growth") {
    return (
      <span className="gain">
        {formatPercent(growthRate(tool))}
        <small>{formatGain(tool.signals?.starsGained ?? 0)} ★<span className="sr-only"> in {tool.signals?.gainedOverDays} days</span></small>
      </span>
    );
  }
  if (measure === "launch") return <span className="gain">{formatCount(Math.round(launchRate(tool) ?? 0))}<small>★ a day</small></span>;
  if (measure === "stars") return <span>★ {formatCount(tool.signals?.stars ?? 0)}<span className="sr-only"> stars</span></span>;
  return <time dateTime={tool.addedAt}>{formatAge(tool.addedAt)}</time>;
}

/** One ranked column on the home page. */
export function SignalList({ list }: { list: RankedList }) {
  const items = list.tools.slice(0, 5);
  return (
    <section className="signal-list" aria-labelledby={`list-${list.name}`}>
      <header>
        <h3 id={`list-${list.name}`}>{list.title}</h3>
        {items.length > 0 && <Link className="text-link" href={`/track#${list.name}`}>See all<span className="sr-only"> {list.title.toLowerCase()}</span> <span aria-hidden="true">→</span></Link>}
        <p>{list.description}</p>
      </header>
      {items.length > 0 ? (
        <ol>
          {items.map((tool) => (
            <li key={tool.slug}>
              <Link href={`/tools/${tool.slug}`}>
                <ToolIcon name={tool.name} signals={tool.signals} />
                <span className="signal-list-name">{tool.name}<small>{tool.oneLiner}</small></span>
                <Figure measure={list.measure} tool={tool} />
              </Link>
            </li>
          ))}
        </ol>
      ) : <p className="signal-list-empty">{list.empty}</p>}
    </section>
  );
}
