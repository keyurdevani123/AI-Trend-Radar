import type { Metadata } from "next";
import Link from "next/link";
import { ComparePicker, CompareRemove } from "@/components/ComparePicker";
import { DirectoryNotice } from "@/components/DirectoryNotice";
import { ToolIcon } from "@/components/ToolIcon";
import { Unavailable } from "@/components/Unavailable";
import type { Tool } from "@/lib/catalog";
import { compareHref, parseCompare } from "@/lib/compare";
import { formatAge, formatDate, formatGain, formatNumber, formatPrice, PRICING_LABELS } from "@/lib/format";
import { getDirectory } from "@/lib/server/directory";
import { popularTools, relatedTools } from "@/lib/signals";

export const metadata: Metadata = {
  title: "Compare AI tools side by side",
  description: "Put up to three AI tools next to each other: price, best use, limits, licence, stars, and last update.",
  alternates: { canonical: "/compare" },
};

const ROWS: { label: string; render: (tool: Tool) => React.ReactNode }[] = [
  { label: "What it does", render: (tool) => tool.oneLiner },
  { label: "Best for", render: (tool) => tool.audience },
  { label: "Use it to", render: (tool) => <ul>{tool.useCases.map((item) => <li key={item}>{item}</li>)}</ul> },
  { label: "Limitations", render: (tool) => tool.limitations },
  { label: "Price", render: (tool) => tool.pricing && <><strong>{PRICING_LABELS[tool.pricing.model]}</strong><small>{formatPrice(tool.pricing)}</small></> },
  { label: "Licence", render: (tool) => tool.repo?.license },
  { label: "Category", render: (tool) => tool.category },
  { label: "GitHub stars", render: (tool) => tool.signals && formatNumber(tool.signals.stars) },
  { label: "Gained in ~7 days", render: (tool) => tool.signals?.starsGained != null && formatGain(tool.signals.starsGained) },
  { label: "Last updated", render: (tool) => tool.signals?.repoUpdatedAt && formatAge(tool.signals.repoUpdatedAt) },
  { label: "First released", render: (tool) => tool.repo?.createdAt && formatDate(tool.repo.createdAt) },
  { label: "Main language", render: (tool) => tool.repo?.language },
  { label: "Website", render: (tool) => <a href={tool.officialUrl} target="_blank" rel="noopener noreferrer">{new URL(tool.officialUrl).hostname.replace(/^www\./, "")} ↗</a> },
];

export default async function ComparePage({ searchParams }: { searchParams: Promise<{ tools?: string | string[] }> }) {
  const requested = parseCompare((await searchParams).tools);
  const directory = await getDirectory();
  if (directory.status === "error") return <Unavailable message={directory.message} />;
  const chosen = requested.flatMap((slug) => directory.tools.find((tool) => tool.slug === slug) ?? []);
  const slugs = chosen.map((tool) => tool.slug);
  const options = directory.tools.filter((tool) => !slugs.includes(tool.slug))
    .sort((left, right) => left.category.localeCompare(right.category) || left.name.localeCompare(right.name))
    .map(({ slug, name, category }) => ({ slug, name, category }));

  const rows = ROWS.map(({ label, render }) => ({ label, cells: chosen.map(render) })).filter(({ cells }) => cells.some(Boolean));

  // With one tool picked, suggest partners for it; otherwise suggest popular pairs.
  const pairs = (chosen.length ? chosen.slice(0, 1) : popularTools(directory.tools).slice(0, 6))
    .flatMap((tool) => relatedTools(tool, directory.tools, chosen.length ? 4 : 1).map((other) => [tool, other]));
  const seen = new Set<string>();
  const suggestions = pairs.filter((pair) => {
    const key = pair.map((tool) => tool.slug).sort().join();
    return !seen.has(key) && seen.add(key);
  });

  return (
    <main id="main" className="page-main">
      <DirectoryNotice mode={directory.mode} />
      <section className="page-intro">
        <h1>Compare tools</h1>
        <p>Put up to three tools side by side. Share the page address to share the comparison.</p>
      </section>
      <section className="section-wrap page-section">
        <ComparePicker selected={slugs} options={options} />
        {chosen.length > 0 && (
          <div className="track-table-wrap" tabIndex={0} role="region" aria-label="Comparison">
            <table className={`compare-table${chosen.length > 2 ? " three" : ""}`}>
              <thead>
                <tr>
                  <td />
                  {chosen.map((tool) => (
                    <th key={tool.slug} scope="col">
                      <ToolIcon name={tool.name} signals={tool.signals} />
                      <Link href={`/tools/${tool.slug}`}>{tool.name}</Link>
                      <CompareRemove slug={tool.slug} name={tool.name} selected={slugs} />
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map(({ label, cells }) => (
                  <tr key={label}>
                    <th scope="row">{label}</th>
                    {cells.map((cell, index) => <td key={chosen[index].slug}>{cell || <span className="unknown">Not known</span>}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {chosen.length < 2 && suggestions.length > 0 && (
          <div className="compare-suggestions">
            <h2>{chosen.length ? `Similar to ${chosen[0].name}` : "Start with one of these"}</h2>
            <div className="chip-row">
              {suggestions.map(([tool, other]) => (
                <Link key={`${tool.slug}-${other.slug}`} className="chip" href={compareHref([tool.slug, other.slug])}>{tool.name} vs {other.name}</Link>
              ))}
            </div>
          </div>
        )}
      </section>
    </main>
  );
}
