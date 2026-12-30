import Link from "next/link";
import { categories, catalogUpdatedAt, tools } from "@/lib/catalog";
import { ToolCard } from "@/components/ToolCard";

export default function HomePage() {
  return (
    <main id="main">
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
          <div className="hero-meta"><span>10 curated starting points</span><span className="meta-divider">·</span><span>Seed updated {new Date(`${catalogUpdatedAt}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })}</span><span className="meta-divider">·</span><span>No paid rankings</span></div>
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
            <Link className="category-chip" href={`/explore?category=${encodeURIComponent(category)}`} key={category}>
              <span className="chip-number">0{index + 1}</span>{category}<span aria-hidden="true">↗</span>
            </Link>
          ))}
        </div>
      </section>

      <section className="section-wrap picks-section" aria-labelledby="picks-title">
        <div className="section-heading">
          <div>
            <p className="eyebrow eyebrow-dark">A USEFUL PLACE TO BEGIN</p>
            <h2 id="picks-title">Explore the directory</h2>
            <p className="section-subtitle">A small, hand-curated set of starting points. Details and pricing can change—check the official source.</p>
          </div>
          <Link className="text-link" href="/explore">See all {tools.length} tools <span aria-hidden="true">→</span></Link>
        </div>
        <div className="tool-grid">
          {tools.slice(0, 6).map((tool) => <ToolCard key={tool.slug} tool={tool} />)}
        </div>
      </section>

      <section className="signal-banner" id="how-it-works">
        <div className="signal-symbol" aria-hidden="true">↗</div>
        <div>
          <p className="eyebrow">TRANSPARENCY OVER HYPE</p>
          <h2>“Trending” should come with receipts.</h2>
          <p>We don’t invent popularity scores. Trend labels will appear only when dated, comparable source data supports them.</p>
        </div>
        <Link href="/track" className="button button-light">Track trends <span aria-hidden="true">→</span></Link>
      </section>
    </main>
  );
}
