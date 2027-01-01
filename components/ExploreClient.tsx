"use client";

import { useDeferredValue, useEffect, useMemo, useState } from "react";
import { ToolCard } from "@/components/ToolCard";
import { PRICING_LABELS } from "@/lib/format";
import { searchTools, type ToolSummary } from "@/lib/search";

type Category = { slug: string; name: string; toolCount: number };
export type ExploreFilters = { q: string; category: string; pricing: string; sort: string };

const PAGE_SIZE = 12;
const NO_FILTERS: ExploreFilters = { q: "", category: "", pricing: "", sort: "" };

const byStars = (left: ToolSummary, right: ToolSummary) => (right.signals?.stars ?? -1) - (left.signals?.stars ?? -1);
const SORTS: Record<string, (left: ToolSummary, right: ToolSummary) => number> = {
  newest: (left, right) => right.addedAt.localeCompare(left.addedAt),
  stars: byStars,
  name: (left, right) => left.name.localeCompare(right.name),
};

export function ExploreClient({ tools, categories, initial }: {
  tools: ToolSummary[];
  categories: Category[];
  initial: ExploreFilters;
}) {
  const [filters, setFilters] = useState(initial);
  const [visible, setVisible] = useState(PAGE_SIZE);
  const query = useDeferredValue(filters.q);

  const matches = useMemo(() => {
    const categoryName = categories.find((item) => item.slug === filters.category)?.name;
    const found = searchTools(tools, query).filter((tool) =>
      (!categoryName || tool.category === categoryName) &&
      (!filters.pricing || (filters.pricing === "unverified" ? !tool.pricing : tool.pricing?.model === filters.pricing)));
    const sort = SORTS[filters.sort];
    return sort ? found.sort(sort) : found;
  }, [tools, categories, query, filters.category, filters.pricing, filters.sort]);

  // Keep the address shareable without a server round trip for every keystroke.
  useEffect(() => {
    const params = new URLSearchParams(Object.entries(filters).filter(([, value]) => value));
    window.history.replaceState(null, "", params.size ? `?${params}` : window.location.pathname);
  }, [filters]);

  function update(change: Partial<ExploreFilters>) {
    setFilters((current) => ({ ...current, ...change }));
    setVisible(PAGE_SIZE);
  }

  return (
    <>
      <div className="explore-controls">
        <label className="search-field">
          <span className="sr-only">Search tools by name or task</span>
          <span aria-hidden="true" className="search-icon">⌕</span>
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
            <option value="unverified">Price unverified</option>
          </select>
        </label>
        <label className="select-field sort-field">
          <span className="sr-only">Sort</span>
          <select value={filters.sort} onChange={(event) => update({ sort: event.target.value })}>
            <option value="">Best match</option>
            <option value="newest">Newest</option>
            <option value="stars">Most stars</option>
            <option value="name">Name A–Z</option>
          </select>
        </label>
      </div>
      <p className="results-count" aria-live="polite">{matches.length} {matches.length === 1 ? "tool" : "tools"}</p>
      {matches.length ? (
        <div className="tool-grid">{matches.slice(0, visible).map((tool) => <ToolCard key={tool.slug} tool={tool} />)}</div>
      ) : (
        <div className="empty-state">
          <h2>{tools.length ? "No tools match those filters" : "The directory is being filled"}</h2>
          <p>{tools.length ? "Try a broader task, or clear the filters." : "New listings are added twice a day."}</p>
          {tools.length > 0 && <button type="button" className="button button-secondary" onClick={() => update(NO_FILTERS)}>Clear filters</button>}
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
