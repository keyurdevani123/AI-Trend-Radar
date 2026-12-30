"use client";

import { useMemo, useState } from "react";
import { filterTools, type Tool } from "@/lib/catalog";
import type { DirectoryCategory } from "@/lib/server/directory";
import { ToolCard } from "@/components/ToolCard";

export function ExploreClient({
  tools,
  categories,
  initialQuery = "",
  initialCategory = "",
}: {
  tools: Tool[];
  categories: DirectoryCategory[];
  initialQuery?: string;
  initialCategory?: string;
}) {
  const [query, setQuery] = useState(initialQuery);
  const [category, setCategory] = useState(initialCategory);
  const [pricing, setPricing] = useState("");
  const [sort, setSort] = useState("relevance");
  const [page, setPage] = useState(1);
  const pageSize = 12;
  const filtered = useMemo(() => {
    const categoryName = categories.find((item) => item.slug === category)?.name ?? "";
    const matches = filterTools({ query, category: categoryName, items: tools }).filter((tool) =>
      !pricing || (pricing === "unverified" ? !tool.pricing : tool.pricing?.model === pricing),
    );
    if (sort === "name") matches.sort((left, right) => left.name.localeCompare(right.name));
    if (sort === "newest") matches.sort((left, right) => right.addedAt.localeCompare(left.addedAt));
    return matches;
  }, [tools, categories, query, category, pricing, sort]);
  const results = useMemo(
    () => filtered.slice((page - 1) * pageSize, page * pageSize),
    [filtered, page],
  );
  const pageCount = Math.ceil(filtered.length / pageSize);

  function updateQuery(value: string) {
    setQuery(value);
    setPage(1);
  }

  return (
    <>
      <div className="explore-controls">
        <label className="search-field">
          <span className="sr-only">Search tools by name or use case</span>
          <span aria-hidden="true" className="search-icon">⌕</span>
          <input
            type="search"
            value={query}
            onChange={(event) => updateQuery(event.target.value)}
            placeholder="Try “research”, “voice”, or “coding”"
          />
        </label>
        <label className="select-field">
          <span className="sr-only">Filter by category</span>
          <select value={category} onChange={(event) => { setCategory(event.target.value); setPage(1); }}>
          <option value="">All categories</option>
          {categories.map((item) => <option key={item.slug} value={item.slug}>{item.name} ({item.toolCount})</option>)}
          </select>
        </label>
        <label className="select-field">
          <span className="sr-only">Filter by verified pricing</span>
          <select value={pricing} onChange={(event) => { setPricing(event.target.value); setPage(1); }}>
          <option value="">Any pricing status</option>
          <option value="free">Free · verified</option>
          <option value="freemium">Freemium · verified</option>
          <option value="paid">Paid · verified</option>
          <option value="usage_based">Usage-based · verified</option>
          <option value="contact_sales">Contact sales · verified</option>
          <option value="unverified">Pricing not verified</option>
          </select>
        </label>
        <label className="select-field sort-field">
          <span className="sr-only">Sort tools</span>
          <select value={sort} onChange={(event) => { setSort(event.target.value); setPage(1); }}>
          <option value="relevance">Sort: relevance</option>
          <option value="newest">Sort: recently added</option>
          <option value="name">Sort: name A–Z</option>
          </select>
        </label>
      </div>
      <p className="results-count" aria-live="polite">
        {filtered.length} {filtered.length === 1 ? "tool" : "tools"} match your filters
      </p>
      {results.length ? (
        <div className="tool-grid">
          {results.map((tool) => <ToolCard key={tool.slug} tool={tool} />)}
        </div>
      ) : (
        <div className="empty-state">
          <span className="empty-icon" aria-hidden="true">⌕</span>
          <h2>{tools.length ? "No tools match those filters" : "The published directory is empty"}</h2>
          <p>{tools.length ? "Try a broader task, another category, or clear your pricing filter." : "Curators are reviewing the first listings. Suggest a tool if you know one worth considering."}</p>
          <button className="button button-secondary" onClick={() => { setQuery(""); setCategory(""); setPricing(""); setSort("relevance"); setPage(1); }}>
          {tools.length ? "Clear filters" : "Reset"}
          </button>
        </div>
      )}
      {pageCount > 1 && (
        <nav className="pagination" aria-label="Tool results pages">
          <button className="button button-secondary" disabled={page === 1} onClick={() => setPage((current) => current - 1)}>Previous</button>
          <span>Page {page} of {pageCount}</span>
          <button className="button button-secondary" disabled={page === pageCount} onClick={() => setPage((current) => current + 1)}>Next</button>
        </nav>
      )}
      <aside className="signal-note">
        <strong>Pricing filters show only current, sourced facts.</strong> Listings without an
        unexpired verification record remain marked unverified. Candidate repositories do not
        appear here until a curator publishes a separate tool listing.
      </aside>
    </>
  );
}
