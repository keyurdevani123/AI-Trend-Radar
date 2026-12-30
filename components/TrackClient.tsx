"use client";

import Link from "next/link";
import { useState } from "react";
import { tools } from "@/lib/catalog";

type TrackTab = "new" | "popular" | "rising";

const tabs: { id: TrackTab; label: string; description: string }[] = [
  { id: "new", label: "New", description: "Recently added to this directory" },
  { id: "popular", label: "Popular", description: "Strongest comparable recent engagement" },
  { id: "rising", label: "Rising", description: "Growing quickly in its own source and category" },
];

export function TrackClient() {
  const [activeTab, setActiveTab] = useState<TrackTab>("new");
  const recentTools = [...tools].sort((left, right) => right.addedAt.localeCompare(left.addedAt));

  return (
    <>
      <div className="trend-tabs" role="tablist" aria-label="Tool discovery signals">
        {tabs.map((tab) => (
          <button
            aria-selected={activeTab === tab.id}
            className={`trend-tab${activeTab === tab.id ? " active" : ""}`}
            id={`tab-${tab.id}`}
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            role="tab"
            type="button"
          >
            <span>{tab.label}</span>
            <small>{tab.description}</small>
          </button>
        ))}
      </div>
      {activeTab === "new" ? (
        <section aria-labelledby="tab-new" className="track-results" role="tabpanel">
          <p className="signal-note"><strong>“New” means newly added to this directory</strong>, not a claim about a product’s launch date. Popularity and growth are not inferred from directory order.</p>
          <div className="tool-grid">
            {recentTools.map((tool) => (
              <article className="track-card" key={tool.slug}>
                <span className="category-label">{tool.category}</span>
                <h2><Link href={`/tools/${tool.slug}`}>{tool.name}</Link></h2>
                <p>{tool.oneLiner}</p>
                <time dateTime={tool.addedAt}>Added {new Date(`${tool.addedAt}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })}</time>
              </article>
            ))}
          </div>
        </section>
      ) : (
        <section aria-labelledby={`tab-${activeTab}`} className="track-empty" role="tabpanel">
          <span className="empty-icon" aria-hidden="true">⌁</span>
          <h2>{activeTab === "popular" ? "No comparable engagement data yet" : "No growth history yet"}</h2>
          <p>
            {activeTab === "popular"
              ? "Popular lists need dated engagement snapshots from the same source and category. GitHub stars and Hacker News points will never be blended."
              : "Rising lists need at least two comparable snapshots spanning about seven days. The score will explain observed growth instead of showing an unexplained rank."}
          </p>
          <Link className="text-link" href="/explore">Explore curated tools <span aria-hidden="true">→</span></Link>
        </section>
      )}
    </>
  );
}
