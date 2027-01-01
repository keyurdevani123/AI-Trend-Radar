"use client";

import { useDeferredValue, useEffect, useMemo, useState } from "react";
import { Icon } from "@/components/Icon";
import { ToolCard } from "@/components/ToolCard";
import { PRICING_LABELS } from "@/lib/format";
import { filterTools, NO_FILTERS, type ExploreFilters, type ToolSummary } from "@/lib/search";
import { useList } from "@/lib/shortlist";

type Category = { slug: string; name: string; toolCount: number };

const PAGE_SIZE = 24;
const TOGGLES: { key: "open" | "active" | "saved"; label: string }[] = [
  { key: "open", label: "Open source" },
  { key: "active", label: "Active this month" },
  { key: "saved", label: "Saved by me" },
];

export function ExploreClient({ tools, categories, initial }: {
  tools: ToolSummary[];
  categories: Category[];
  initial: ExploreFilters;
}) {
  const [filters, setFilters] = useState(initial);
  const [visible, setVisible] = useState(PAGE_SIZE);
  const deferred = useDeferredValue(filters);
  const saved = useList("saved");

  const matches = useMemo(() => filterTools(tools, deferred, {
    categoryName: categories.find((item) => item.slug === deferred.category)?.name, saved, now: Date.now(),
  }), [tools, categories, deferred, saved]);
  const isFiltered = Object.entries(filters).some(([key, value]) => key !== "sort" && value);

  // Keep the address shareable without a server round trip for every keystroke.
  useEffect(() => {
    const params = new URLSearchParams(Object.entries(filters).filter(([, value]) => value));
    window.history.replaceState(null, "", params.size ? `?${params}` : window.location.pathname);
  }, [filters]);

  function update(change: Partial<ExploreFilters>) {
    setFilters((current) => ({ ...current, ...change }));
    setVisible(PAGE_SIZE);
  }

  const nothingSaved = Boolean(filters.saved) && saved.length === 0;
  return (
    <>
      <div className="explore-controls">
        <label className="search-field">
          <span className="sr-only">Search tools by name or task</span>
          <Icon name="search" />
          <input
            type="search"
            value={filters.q}
            onChange={(event) => update({ q: event.target.value })}
            placeholder="Try “chat with my PDF files” or “cursor”"
          />
        </label>
        <label className="select-field">
          <span className="sr-only">Category</span>
          <select value={filters.category} onChange={(event) => update({ category: event.target.value })}>
            <option value="">All categories</option>
            {categories.map((item) => <option key={item.slug} value={item.slug}>{item.name} ({item.toolCount})</option>)}
          </select>
        </label>
        <label className="select-field">
          <span className="sr-only">Pricing</span>
          <select value={filters.pricing} onChange={(event) => update({ pricing: event.target.value })}>
            <option value="">Any price</option>
            {Object.entries(PRICING_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            <option value="unverified">Price not checked</option>
          </select>
        </label>
        <label className="select-field">
          <span className="sr-only">Sort</span>
          <select value={filters.sort} onChange={(event) => update({ sort: event.target.value })}>
            <option value="">{filters.q ? "Best match" : "Newest first"}</option>
            <option value="stars">Most stars</option>
            <option value="updated">Recently updated</option>
            <option value="name">Name A–Z</option>
          </select>
        </label>
      </div>
      <div className="explore-bar">
        <div className="chip-row" role="group" aria-label="Quick filters">
          {TOGGLES.map(({ key, label }) => (
            <button key={key} type="button" className="chip" title={key === "active" ? "Code updated in the last 30 days" : undefined} aria-pressed={Boolean(filters[key])} onClick={() => update({ [key]: filters[key] ? "" : "1" })}>
              {label}{key === "saved" && saved.length > 0 && <small>{saved.length}</small>}
            </button>
          ))}
          {isFiltered && <button type="button" className="chip-clear" onClick={() => update({ ...NO_FILTERS, sort: filters.sort })}>Clear all</button>}
        </div>
        <p className="results-count" aria-live="polite">{matches.length} {matches.length === 1 ? "tool" : "tools"}</p>
      </div>
      {matches.length ? (
        <div className="tool-grid">{matches.slice(0, visible).map((tool) => <ToolCard key={tool.slug} tool={tool} />)}</div>
      ) : (
        <div className="empty-state">
          <h2>{nothingSaved ? "Nothing saved yet" : tools.length ? "No tools match those filters" : "The directory is being filled"}</h2>
          <p>{nothingSaved ? "Use the heart on any tool to keep it here. Saved tools stay in this browser."
            : tools.length ? "Try a broader task, or clear the filters." : "New listings are added twice a day."}</p>
          {tools.length > 0 && <button type="button" className="button button-secondary" onClick={() => update(NO_FILTERS)}>Show all tools</button>}
        </div>
      )}
      {matches.length > visible && (
        <div className="pagination">
          <button type="button" className="button button-secondary" onClick={() => setVisible((count) => count + PAGE_SIZE)}>
            Show more ({matches.length - visible} left)
          </button>
        </div>
      )}
    </>
  );
}
