import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getToolBySlug, tools } from "@/lib/catalog";

export function generateStaticParams() {
  return tools.map((tool) => ({ slug: tool.slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const tool = getToolBySlug(slug);
  if (!tool) return {};
  return {
    title: `${tool.name}: use cases, fit, and limitations`,
    description: `${tool.oneLiner} See who it may suit, practical use cases, limitations, and the official source.`,
    alternates: { canonical: `/tools/${tool.slug}` },
    openGraph: {
      title: `${tool.name} — AI Trend Radar`,
      description: tool.oneLiner,
      type: "article",
    },
  };
}

export default async function ToolPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const tool = getToolBySlug(slug);
  if (!tool) notFound();

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: tool.name,
    applicationCategory: tool.category,
    description: tool.description,
    url: tool.officialUrl,
  };

  return (
    <main id="main" className="page-main detail-page">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      <div className="detail-topline">
        <Link href="/explore" className="back-link"><span aria-hidden="true">←</span> Explore tools</Link>
        <span className="category-label">{tool.category}</span>
      </div>
      <section className="detail-hero">
        <p className="eyebrow eyebrow-dark">TOOL FIELD NOTE</p>
        <h1>{tool.name}</h1>
        <p className="detail-lede">{tool.oneLiner}</p>
        <a className="button button-primary" href={tool.officialUrl} target="_blank" rel="noopener noreferrer">
          Visit official website <span aria-hidden="true">↗</span>
        </a>
        <p className="source-disclaimer">Opens the provider’s site. Features, access, and pricing may change.</p>
      </section>

      <div className="detail-layout">
        <div className="detail-content">
          <section className="detail-block">
            <p className="eyebrow eyebrow-dark">OVERVIEW</p>
            <h2>What it does</h2>
            <p>{tool.description}</p>
          </section>
          <section className="detail-block">
            <p className="eyebrow eyebrow-dark">PRACTICAL FIT</p>
            <h2>Who it may suit</h2>
            <p>{tool.audience}</p>
            <h3>Use cases to explore</h3>
            <ul className="use-case-list">{tool.useCases.map((useCase) => <li key={useCase}>{useCase}</li>)}</ul>
          </section>
          <section className="detail-block limitation-block">
            <p className="eyebrow eyebrow-dark">BEFORE YOU CHOOSE</p>
            <h2>Limitations to keep in mind</h2>
            <p>{tool.limitations}</p>
          </section>
        </div>
        <aside className="detail-aside">
          <div className="aside-card">
            <span className="aside-icon" aria-hidden="true">↗</span>
            <h2>Pricing & availability</h2>
            <p>Not independently verified here. Check the provider’s current pricing and regional availability.</p>
            <a href={tool.officialUrl} target="_blank" rel="noopener noreferrer">Check official site <span aria-hidden="true">↗</span></a>
          </div>
          <div className="aside-card source-card">
            <p className="eyebrow eyebrow-dark">SOURCES</p>
            <h2>Start with the source</h2>
            <ul>
              {tool.sources.map((source) => (
                <li key={source.url}>
                  <a href={source.url} target="_blank" rel="noopener noreferrer">{source.label} <span aria-hidden="true">↗</span></a>
                </li>
              ))}
            </ul>
            <p className="source-note">This directory links to official sources and does not claim independent verification of current features or pricing.</p>
          </div>
          <Link href="/suggest" className="report-link">Suggest an update <span aria-hidden="true">→</span></Link>
        </aside>
      </div>
    </main>
  );
}
