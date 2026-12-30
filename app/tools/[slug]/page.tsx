import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { DirectoryNotice } from "@/components/DirectoryNotice";
import { getDirectory } from "@/lib/server/directory";

export const revalidate = 300;

type ToolParams = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: ToolParams): Promise<Metadata> {
  const { slug } = await params;
  const directory = await getDirectory();
  if (directory.status === "error") return {};
  const tool = directory.tools.find((item) => item.slug === slug);
  if (!tool) return {};

  return {
    title: `${tool.name}: use cases, evidence, and pricing status`,
    description: `${tool.oneLiner} Review fit, limitations, source links, and the date pricing was last checked.`,
    alternates: { canonical: `/tools/${tool.slug}` },
    openGraph: {
      title: `${tool.name} — AI Trend Radar`,
      description: tool.oneLiner,
      type: "article",
    },
  };
}

function displayDate(value: string): string {
  return new Date(value).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

export default async function ToolPage({ params }: ToolParams) {
  const { slug } = await params;
  const directory = await getDirectory();
  if (directory.status === "error") {
    return (
      <main id="main" className="page-main">
        <section className="page-intro">
          <p className="eyebrow eyebrow-dark">DIRECTORY UNAVAILABLE</p>
          <h1>We couldn’t load this listing.</h1>
          <p>{directory.message}</p>
        </section>
      </main>
    );
  }
  const tool = directory.tools.find((item) => item.slug === slug);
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
      <DirectoryNotice mode={directory.mode} />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }}
      />
      <div className="detail-topline">
        <Link href="/explore" className="back-link"><span aria-hidden="true">←</span> Explore tools</Link>
        <span className="category-label">{tool.category}</span>
      </div>
      <section className="detail-hero">
        <p className="eyebrow eyebrow-dark">EDITORIAL TOOL PROFILE</p>
        <h1>{tool.name}</h1>
        <p className="detail-lede">{tool.oneLiner}</p>
        <a className="button button-primary" href={tool.officialUrl} target="_blank" rel="noopener noreferrer">
          Visit official website <span aria-hidden="true">↗</span>
        </a>
        <p className="source-disclaimer">Opens an external provider site. We do not imply endorsement or guarantee current availability.</p>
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
            <h3>Tasks to evaluate</h3>
            <ul className="use-case-list">{tool.useCases.map((useCase) => <li key={useCase}>{useCase}</li>)}</ul>
          </section>
          <section className="detail-block limitation-block">
            <p className="eyebrow eyebrow-dark">TRADE-OFFS</p>
            <h2>Limitations to check</h2>
            <p>{tool.limitations}</p>
          </section>
        </div>
        <aside className="detail-aside">
          <div className="aside-card">
            <span className="aside-icon" aria-hidden="true">₹</span>
            <h2>Pricing status</h2>
            {tool.pricing ? (
              <>
                <p><strong>{tool.pricing.label}</strong>{tool.pricing.amount !== null && tool.pricing.currency
                  ? ` · ${new Intl.NumberFormat("en-IN", { style: "currency", currency: tool.pricing.currency, maximumFractionDigits: 2 }).format(tool.pricing.amount)}${tool.pricing.period ? `/${tool.pricing.period}` : ""}`
                  : ""}</p>
                <p>Checked {displayDate(tool.pricing.checkedAt)} · valid through {displayDate(tool.pricing.validUntil)}.</p>
                <a href={tool.pricing.sourceUrl} target="_blank" rel="noopener noreferrer">Pricing evidence ↗</a>
              </>
            ) : (
              <>
                <p>No current, dated pricing fact is stored. Check the provider’s pricing page for current plans, taxes, and regional availability.</p>
                <a href={tool.officialUrl} target="_blank" rel="noopener noreferrer">Check provider site ↗</a>
              </>
            )}
          </div>
          <div className="aside-card source-card">
            <p className="eyebrow eyebrow-dark">EVIDENCE</p>
            <h2>Sources & review dates</h2>
            {tool.sources.length > 0 ? (
              <ul>
                {tool.sources.map((source) => (
                  <li key={`${source.url}-${source.label}`}>
                    <a href={source.url} target="_blank" rel="noopener noreferrer">{source.label} <span aria-hidden="true">↗</span></a>
                    <p className="source-check">
                      {source.verifiedAt ? `Checked ${displayDate(source.verifiedAt)}` : "Not independently checked"}
                    </p>
                  </li>
                ))}
              </ul>
            ) : (
              <p>No source record has been added yet. Use the official website link above as a starting point.</p>
            )}
            <p className="source-note">
              {tool.lastVerifiedAt
                ? `Latest recorded review: ${displayDate(tool.lastVerifiedAt)}.`
                : "No dated editorial or source verification is recorded for this listing."}
            </p>
          </div>
          <Link
            href={`/suggest?tool=${encodeURIComponent(tool.name)}&url=${encodeURIComponent(tool.officialUrl)}`}
            className="report-link"
          >
            Suggest a correction <span aria-hidden="true">→</span>
          </Link>
        </aside>
      </div>
    </main>
  );
}
