import Link from "next/link";
import { DirectoryNotice } from "@/components/DirectoryNotice";
import { SignalList } from "@/components/SignalList";
import { Unavailable } from "@/components/Unavailable";
import { formatDate } from "@/lib/format";
import { getDirectory } from "@/lib/server/directory";

export const revalidate = 1800;

const EXAMPLES = ["Chat with PDF files", "Write code faster", "Edit video", "Automate a workflow"];

export default async function HomePage() {
  const directory = await getDirectory();
  if (directory.status === "error") return <Unavailable message={directory.message} />;
  const { categories, tools } = directory;

  return (
    <main id="main">
      <DirectoryNotice mode={directory.mode} />
      <section className="hero">
        <div className="hero-glow" aria-hidden="true" />
        <div className="hero-inner">
          <h1>Find the right AI tool<br /><span>for the work you do.</span></h1>
          <p className="hero-copy">
            Describe your task in plain words. Every listing shows what a tool does, who it suits,
            its limits, and where the facts came from.
          </p>
          <form className="hero-search" action="/explore">
            <span className="search-icon" aria-hidden="true">⌕</span>
            <label className="sr-only" htmlFor="home-search">Search AI tools by name or task</label>
            <input id="home-search" name="q" type="search" placeholder="What are you trying to do?" />
            <button type="submit">Search</button>
          </form>
          <p className="hero-examples">
            {EXAMPLES.map((example) => <Link key={example} href={`/explore?q=${encodeURIComponent(example)}`}>{example}</Link>)}
          </p>
          <p className="hero-meta">
            <span>{tools.length} tools</span>
            {directory.measuredAt && <span>Star counts from {formatDate(directory.measuredAt)}</span>}
            <span>No paid rankings</span>
          </p>
        </div>
      </section>

      <section className="section-wrap signals-section" aria-labelledby="signals-title">
        <div className="section-heading">
          <h2 id="signals-title">What’s moving in AI</h2>
          <Link className="text-link" href="/track">Full rankings <span aria-hidden="true">→</span></Link>
        </div>
        <div className="signal-lists">
          <SignalList list="new" tools={tools} />
          <SignalList list="popular" tools={tools} />
          <SignalList list="rising" tools={tools} />
        </div>
      </section>

      <section className="section-wrap category-section" aria-labelledby="category-title">
        <div className="section-heading">
          <h2 id="category-title">Browse by task</h2>
          <Link className="text-link" href="/explore">All tools <span aria-hidden="true">→</span></Link>
        </div>
        <div className="category-list">
          {categories.map((category) => (
            <Link className="category-chip" href={`/categories/${category.slug}`} key={category.slug}>
              <span className="category-chip-name">{category.name}</span>
              <span className="category-count">{category.toolCount} {category.toolCount === 1 ? "tool" : "tools"}</span>
            </Link>
          ))}
        </div>
      </section>

      <section className="signal-banner">
        <div>
          <h2>Know a tool that belongs here?</h2>
          <p>Send the link. We check it and prepare the listing.</p>
        </div>
        <Link href="/suggest" className="button button-light">Suggest a tool</Link>
      </section>
    </main>
  );
}
