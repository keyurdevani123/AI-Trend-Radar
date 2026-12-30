import Link from "next/link";
import { DirectoryNotice } from "@/components/DirectoryNotice";
import { ToolCard } from "@/components/ToolCard";
import { getDirectory } from "@/lib/server/directory";

export const revalidate = 300;

export default async function HomePage() {
  const directory = await getDirectory();
  if (directory.status === "error") {
    return (
      <main id="main" className="page-main">
        <section className="page-intro">
          <p className="eyebrow eyebrow-dark">DIRECTORY UNAVAILABLE</p>
          <h1>We couldn’t load the live catalog.</h1>
          <p>{directory.message}</p>
        </section>
      </main>
    );
  }
  const { categories, tools } = directory;
  const listingLabel = directory.mode === "sample" ? "preview listings" : "published tools";

  return (
    <main id="main">
      <DirectoryNotice mode={directory.mode} />
      <section className="hero">
        <div className="hero-glow" aria-hidden="true" />
        <div className="hero-inner">
          <p className="eyebrow"><span className="live-dot" /> YOUR FIELD GUIDE TO AI TOOLS</p>
          <h1>Find the right AI tool<br /><span>for the work you do.</span></h1>
          <p className="hero-copy">
            Clear use cases, honest trade-offs, and links to the source. Start with what you need
            to do—not another “best tools” list.
          </p>
          <form className="hero-search" action="/explore">
            <span className="search-icon" aria-hidden="true">⌕</span>
            <label className="sr-only" htmlFor="home-search">Search AI tools by task</label>
            <input id="home-search" name="q" placeholder="What are you trying to do?" />
            <button type="submit" aria-label="Search tools">Explore <span aria-hidden="true">→</span></button>
          </form>
          <div className="hero-meta">
            <span>{tools.length} {listingLabel}</span>
            <span className="meta-divider">·</span>
            <span>{directory.verifiedSourceCount} dated source checks</span>
            <span className="meta-divider">·</span>
            <span>No paid rankings</span>
          </div>
        </div>
        <div className="hero-side-note" aria-hidden="true"><span>01</span><span>DISCOVER</span><i /></div>
      </section>

      <section className="section-wrap category-section" aria-labelledby="category-title">
        <div className="section-heading">
          <div>
            <p className="eyebrow eyebrow-dark">START WITH A TASK</p>
            <h2 id="category-title">What are you working on?</h2>
          </div>
          <Link className="text-link" href="/explore">Browse all tools <span aria-hidden="true">→</span></Link>
        </div>
        <div className="category-list">
          {categories.map((category, index) => (
            <Link className="category-chip" href={`/explore?category=${encodeURIComponent(category.slug)}`} key={category.slug}>
              <span className="chip-number">{String(index + 1).padStart(2, "0")}</span>
              <span className="category-chip-name">{category.name}</span>
              <span className="category-count">{category.toolCount} {category.toolCount === 1 ? "tool" : "tools"}</span>
              <span aria-hidden="true">↗</span>
            </Link>
          ))}
        </div>
      </section>

      <section className="section-wrap picks-section" aria-labelledby="picks-title">
        <div className="section-heading">
          <div>
            <p className="eyebrow eyebrow-dark">EDITORIAL DIRECTORY</p>
            <h2 id="picks-title">A few tools to explore</h2>
            <p className="section-subtitle">Listings are selected for practical use cases—not popularity. Verify details with the linked provider.</p>
          </div>
          <Link className="text-link" href="/explore">Explore all tools <span aria-hidden="true">→</span></Link>
        </div>
        {tools.length > 0
          ? <div className="tool-grid">{tools.slice(0, 6).map((tool) => <ToolCard key={tool.slug} tool={tool} />)}</div>
          : <p className="empty-state">The published catalog is being prepared. Suggest a tool to help the first review batch.</p>}
      </section>

      <section className="signal-banner" id="how-it-works">
        <div className="signal-symbol" aria-hidden="true">↗</div>
        <div>
          <p className="eyebrow">A TRUST SIGNAL, NOT A SCORE</p>
          <h2>Every claim needs a source and a date.</h2>
          <p>Pricing expires when its verification window ends. Popular and rising signals stay separate by source and category.</p>
        </div>
        <Link href="/track" className="button button-light">Track trends <span aria-hidden="true">→</span></Link>
      </section>
    </main>
  );
}
