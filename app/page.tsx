import Link from "next/link";
import { CategoryShowcase } from "@/components/CategoryShowcase";
import { DirectoryNotice } from "@/components/DirectoryNotice";
import { Icon } from "@/components/Icon";
import { SignalList } from "@/components/SignalList";
import { Unavailable } from "@/components/Unavailable";
import { formatDate } from "@/lib/format";
import { summarize } from "@/lib/search";
import { getDirectory } from "@/lib/server/directory";
import { LIST_NAMES, newestTools, rankedList } from "@/lib/signals";

export const revalidate = 1800;

const EXAMPLES = ["Chat with PDF files", "Write code faster", "Edit video", "Automate a workflow", "Run AI offline", "Make images"];
const SHOWN_PER_CATEGORY = 6;

export default async function HomePage() {
  const directory = await getDirectory();
  if (directory.status === "error") return <Unavailable message={directory.message} />;
  const { categories, tools } = directory;
  const now = new Date();
  const newest = newestTools(tools);

  return (
    <main id="main">
      <DirectoryNotice mode={directory.mode} />
      <section className="hero">
        <div className="hero-inner">
          <h1>Find the right AI tool <span>for the work you do.</span></h1>
          <form className="hero-search" action="/explore" role="search">
            <Icon name="search" />
            <label className="sr-only" htmlFor="home-search">Search AI tools by name or task</label>
            <input id="home-search" name="q" type="search" placeholder="What are you trying to do?" />
            <button type="submit">Search</button>
          </form>
          <p className="hero-examples">
            {EXAMPLES.map((example) => <Link key={example} href={`/explore?q=${encodeURIComponent(example)}`}>{example}</Link>)}
          </p>
          <p className="hero-meta">
            <span>{tools.length} tools in {categories.length} categories</span>
            {directory.measuredAt && <span>Updated {formatDate(directory.measuredAt)}</span>}
            <span>No paid rankings</span>
          </p>
        </div>
      </section>

      <section className="section-wrap home-section" aria-labelledby="signals-title">
        <h2 id="signals-title" className="sr-only">New, popular, and rising</h2>
        <div className="signal-lists">
          {LIST_NAMES.map((name) => <SignalList key={name} list={rankedList(name, tools, now)} />)}
        </div>
      </section>

      <section className="section-wrap home-section" aria-labelledby="category-title">
        <div className="section-heading">
          <h2 id="category-title">Browse by category</h2>
          <Link className="text-link" href="/explore">All {tools.length} tools <span aria-hidden="true">→</span></Link>
        </div>
        <CategoryShowcase categories={[...categories].sort((left, right) => right.toolCount - left.toolCount).map((category) => ({
          ...category,
          tools: newest.filter((tool) => tool.category === category.name)
            .sort((left, right) => (right.signals?.stars ?? 0) - (left.signals?.stars ?? 0))
            .slice(0, SHOWN_PER_CATEGORY)
            .map((tool) => {
              const { keywords: _keywords, useCases: _useCases, ...card } = summarize(tool);
              return card;
            }),
        }))} />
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
