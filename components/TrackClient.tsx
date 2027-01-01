"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ToolActions } from "@/components/ToolActions";
import { ToolIcon } from "@/components/ToolIcon";
import type { Tool } from "@/lib/catalog";
import { formatAge, formatDate, formatGain, formatNumber, formatPercent } from "@/lib/format";
import { growthRate, launchRate, type ListName, type RankedList } from "@/lib/signals";

export type TrackRow = Pick<Tool, "slug" | "name" | "category" | "oneLiner" | "addedAt" | "signals" | "repo">;
export type TrackList = RankedList<TrackRow>;

export function TrackClient({ lists }: { lists: TrackList[] }) {
  const [active, setActive] = useState<ListName>("new");
  useEffect(() => {
    const syncFromAddress = () => {
      const name = window.location.hash.slice(1);
      if (lists.some((list) => list.name === name)) setActive(name as ListName);
    };
    syncFromAddress();
    window.addEventListener("hashchange", syncFromAddress);
    return () => window.removeEventListener("hashchange", syncFromAddress);
  }, [lists]);

  const list = lists.find((item) => item.name === active) ?? lists[0];
  function choose(name: ListName) {
    setActive(name);
    window.history.replaceState(null, "", `#${name}`);
  }

  return (
    <>
      <div className="trend-tabs" role="group" aria-label="Choose a list">
        {lists.map((item) => (
          <button
            key={item.name}
            type="button"
            aria-pressed={active === item.name}
            className={`trend-tab${active === item.name ? " active" : ""}`}
            onClick={() => choose(item.name)}
          >
            <span>{item.title}</span>
            <small>{item.description}</small>
          </button>
        ))}
      </div>
      {list.tools.length > 0 ? (
        <div className="track-table-wrap" tabIndex={0} role="region" aria-label={`${list.title} tools`}>
          <table className="track-table">
            <thead>
              <tr>
                <th scope="col">Tool</th>
                <th scope="col" className="number">Total stars</th>
                <th scope="col" className="number">{list.measure === "launch" ? "Stars a day since launch" : "Gained in ~7 days"}</th>
                <th scope="col">Last updated</th>
                <th scope="col">Language</th>
                <th scope="col">Added here</th>
                <th scope="col"><span className="sr-only">Save or compare</span></th>
              </tr>
            </thead>
            <tbody>
              {list.tools.map((tool) => (
                <tr key={tool.slug}>
                  <th scope="row">
                    <span className="track-tool">
                      <ToolIcon name={tool.name} signals={tool.signals} />
                      <span>
                        <Link href={`/tools/${tool.slug}`}>{tool.name}</Link>
                        <small>{tool.category} · {tool.oneLiner}</small>
                      </span>
                    </span>
                  </th>
                  <td className="number">{tool.signals ? formatNumber(tool.signals.stars) : "—"}</td>
                  <td className="number">
                    {list.measure === "launch" ? <span className="gain">{formatNumber(Math.round(launchRate(tool) ?? 0))}</span>
                      : tool.signals?.starsGained != null
                      ? <span className={tool.signals.starsGained > 0 ? "gain" : ""}>{formatGain(tool.signals.starsGained)}{tool.signals.starsGained > 0 && ` (${formatPercent(growthRate(tool))})`}</span>
                      : "—"}
                  </td>
                  <td suppressHydrationWarning>{tool.signals?.repoUpdatedAt ? formatAge(tool.signals.repoUpdatedAt) : "—"}</td>
                  <td>{tool.repo?.language ?? "—"}</td>
                  <td>{formatDate(tool.addedAt)}</td>
                  <td><ToolActions slug={tool.slug} name={tool.name} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="track-empty">
          <h2>Nothing to rank yet</h2>
          <p>{list.empty}</p>
          <Link className="text-link" href="/explore">Explore all tools <span aria-hidden="true">→</span></Link>
        </div>
      )}
      <aside className="signal-note">
        <strong>What the numbers mean.</strong> Stars show interest from developers on GitHub, not quality or usage.
        A dash means the tool has no public repository linked, or not enough history yet.
      </aside>
    </>
  );
}
