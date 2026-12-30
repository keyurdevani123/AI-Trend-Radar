"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import type { Tool } from "@/lib/catalog";
import type { DirectorySnapshot } from "@/lib/server/directory";
import type { TrendResult } from "@/lib/trends";

type TrackTab = "new" | "popular" | "rising";
type TrendGroup = { key: string; title: string; items: TrendResult[] };

const tabs: { id: TrackTab; label: string; description: string }[] = [
  { id: "new", label: "New", description: "Recently added to this directory" },
  { id: "popular", label: "Popular", description: "Recent engagement, within its source" },
  { id: "rising", label: "Rising", description: "Seven-day growth, within its source" },
];

const METRIC_LABELS: Record<string, string> = {
  "github:stars": "GitHub stars",
  "github:forks": "GitHub forks",
  "hacker_news:hn_points": "Hacker News points",
  "hacker_news:hn_comments": "Hacker News comments",
  "product_hunt:product_hunt_votes": "Product Hunt votes",
  "hugging_face:downloads": "Hugging Face downloads",
  "hugging_face:model_downloads": "Hugging Face model downloads",
};

function formatDate(value: string): string {
  return new Date(value).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

function groupResults(results: TrendResult[]): TrendGroup[] {
  const groups = new Map<string, TrendGroup>();
  for (const result of results) {
    const key = `${result.source}\u0000${result.category}`;
    const group = groups.get(key) ?? {
      key,
      title: `${result.category} · ${METRIC_LABELS[result.source] ?? result.source}`,
      items: [],
    };
    group.items.push(result);
    groups.set(key, group);
  }
  return [...groups.values()].sort((left, right) => left.title.localeCompare(right.title));
}

function TrendCard({
  result,
  tool,
  snapshot,
  type,
}: {
  result: TrendResult;
  tool: Tool | undefined;
  snapshot: DirectorySnapshot | undefined;
  type: "popular" | "rising";
}) {
  if (!tool) return null;
  const roundedChange = Math.round(result.change);
  const change = `${roundedChange > 0 ? "+" : ""}${roundedChange.toLocaleString("en-IN")}`;
  const explanation = type === "popular"
    ? `${change} ${METRIC_LABELS[result.source] ?? "source metric"} between dated snapshots`
    : `${change} ${METRIC_LABELS[result.source] ?? "source metric"} in about 7 days`;

  return (
    <article className="track-card">
      <div className="tool-card-top">
        <span className="category-label">{tool.category}</span>
        <span className={`trend-evidence${result.limitedData ? " limited" : ""}`}>
          {result.limitedData ? "Limited data" : type === "popular" ? "Recent engagement" : "Growing"}
        </span>
      </div>
      <h2><Link href={`/tools/${tool.slug}`}>{tool.name}</Link></h2>
      <p>{tool.oneLiner}</p>
      <p className="trend-explanation">
        {result.limitedData
          ? "Not ranked: at least two fresh snapshots, about seven days apart, are required."
          : explanation}
      </p>
      {snapshot && (
        <p className="trend-source">
        Source: <a href={snapshot.sourceUrl} target="_blank" rel="noopener noreferrer">
            {snapshot.sourceLabel}
          </a>
          {" · "}captured {formatDate(snapshot.capturedAt)}
        </p>
      )}
    </article>
  );
}

export function TrackClient({
  tools,
  snapshots,
  popular,
  rising,
}: {
  tools: Tool[];
  snapshots: DirectorySnapshot[];
  popular: TrendResult[];
  rising: TrendResult[];
}) {
  const [activeTab, setActiveTab] = useState<TrackTab>("new");
  const toolById = useMemo(() => new Map(tools.filter((tool) => tool.id).map((tool) => [tool.id!, tool])), [tools]);
  const groups = useMemo(() => {
    if (activeTab === "new") return [];
    return groupResults(activeTab === "popular" ? popular : rising);
  }, [activeTab, popular, rising]);
  const recentTools = useMemo(
    () => [...tools].sort((left, right) => right.addedAt.localeCompare(left.addedAt)),
    [tools],
  );

  return (
    <>
      <div className="trend-tabs" role="group" aria-label="Tool discovery signals">
        {tabs.map((tab) => (
          <button
            aria-pressed={activeTab === tab.id}
            className={`trend-tab${activeTab === tab.id ? " active" : ""}`}
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            type="button"
          >
            <span>{tab.label}</span>
            <small>{tab.description}</small>
          </button>
        ))}
      </div>
      {activeTab === "new" ? (
        <section className="track-results" aria-label="Recently added tools">
          <p className="signal-note"><strong>“New” means recently added to this directory</strong>, not a claim about a product launch. This list is chronological, not a popularity ranking.</p>
          {recentTools.length > 0 ? (
            <div className="tool-grid">
              {recentTools.map((tool) => (
                <article className="track-card" key={tool.slug}>
                  <div className="tool-card-top">
                    <span className="category-label">{tool.category}</span>
                    <span className="pricing-label">{tool.pricing ? tool.pricing.label : "Pricing not verified"}</span>
                  </div>
                  <h2><Link href={`/tools/${tool.slug}`}>{tool.name}</Link></h2>
                  <p>{tool.oneLiner}</p>
                  <time dateTime={tool.addedAt}>Added {formatDate(tool.addedAt)}</time>
                </article>
              ))}
            </div>
          ) : (
            <div className="track-empty">
              <h2>No published listings yet</h2>
              <p>New candidates remain private until a curator verifies and publishes a tool profile.</p>
              <Link className="text-link" href="/suggest">Suggest a tool <span aria-hidden="true">→</span></Link>
            </div>
          )}
        </section>
      ) : groups.length > 0 ? (
        <section className="trend-groups" aria-label={`${activeTab} tools`}>
          <p className="signal-note">
            <strong>Rankings are source-and-category specific.</strong> The lists below are separate;
            GitHub stars, Hacker News points, and other metrics are never compared as one score.
          </p>
          {groups.map((group) => (
            <section className="trend-group" key={group.key} aria-label={group.title}>
              <div className="trend-group-heading">
                <h2>{group.title}</h2>
                <span>{group.items.filter((item) => !item.limitedData).length} ranked</span>
              </div>
              <div className="tool-grid">
                {group.items.map((result) => (
                  <TrendCard
                    key={result.toolId}
                    result={result}
                    tool={toolById.get(result.toolId)}
                    snapshot={snapshots
                      .filter((item) => item.toolId === result.toolId && item.source === result.source)
                      .sort((left, right) => right.capturedAt.localeCompare(left.capturedAt))[0]}
                    type={activeTab}
                  />
                ))}
              </div>
            </section>
          ))}
        </section>
      ) : (
        <section className="track-empty">
          <span className="empty-icon" aria-hidden="true">⌁</span>
          <h2>{activeTab === "popular" ? "No comparable engagement history yet" : "No seven-day growth history yet"}</h2>
          <p>
            {activeTab === "popular"
              ? "This view needs fresh, dated snapshots for at least two published tools in the same category and source."
              : "This view needs at least two fresh snapshots about seven days apart for published tools. Repository candidates do not count until a curator publishes a linked source."}
          </p>
          <Link className="text-link" href="/explore">Explore curated tools <span aria-hidden="true">→</span></Link>
        </section>
      )}
    </>
  );
}
