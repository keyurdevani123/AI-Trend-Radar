"use client";

import { useMemo, useState } from "react";
import { categories, filterTools } from "@/lib/catalog";
import { ToolCard } from "@/components/ToolCard";

export function ExploreClient({
  initialQuery = "",
  initialCategory = "",
}: {
  initialQuery?: string;
  initialCategory?: string;
}) {
  const [query, setQuery] = useState(initialQuery);
  const [category, setCategory] = useState(initialCategory);
  const results = useMemo(() => filterTools({ query, category }), [query, category]);

  return (
    <>
      <div className="explore-controls">
        <label className="search-field">
          <span className="sr-only">Search tools by name or use case</span>
          <span aria-hidden="true" className="search-icon">⌕</span>
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Try “research”, “voice”, or “coding”"
          />
        </label>
        <label className="select-field">
          <span className="sr-only">Filter by category</span>
          <select value={category} onChange={(event) => setCategory(event.target.value)}>
            <option value="">All categories</option>
            {categories.map((item) => <option key={item} value={item}>{item}</option>)}
          </select>
        </label>
      </div>
      <p className="results-count" aria-live="polite">
        {results.length} {results.length === 1 ? "tool" : "tools"} in the curated directory
      </p>
      {results.length ? (
        <div className="tool-grid">
          {results.map((tool) => <ToolCard key={tool.slug} tool={tool} />)}
        </div>
      ) : (
        <div className="empty-state">
          <span className="empty-icon" aria-hidden="true">⌕</span>
          <h2>No matches yet</h2>
          <p>Try a broader use case or choose “All categories”.</p>
          <button className="button button-secondary" onClick={() => { setQuery(""); setCategory(""); }}>
            Clear filters
          </button>
        </div>
      )}
      <aside className="signal-note">
        <strong>Trend data is not connected yet.</strong> Popular and rising labels will only appear
        when comparable, dated source snapshots are available. These listings are curated starting
        points, not popularity rankings.
      </aside>
    </>
  );
}
