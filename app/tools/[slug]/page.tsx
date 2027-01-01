import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { DirectoryNotice } from "@/components/DirectoryNotice";
import { ToolActions } from "@/components/ToolActions";
import { ToolCard } from "@/components/ToolCard";
import { ToolIcon } from "@/components/ToolIcon";
import { Unavailable } from "@/components/Unavailable";
import type { ReviewedBy, Tool } from "@/lib/catalog";
import { compareHref } from "@/lib/compare";
import { formatAge, formatDate, formatGain, formatNumber, formatPrice, PRICING_LABELS } from "@/lib/format";
import { summarize } from "@/lib/search";
import { getDirectory } from "@/lib/server/directory";
import { relatedTools, usefulTopics } from "@/lib/signals";

export const revalidate = 1800;

type Props = { params: Promise<{ slug: string }> };

const PROVENANCE: Record<ReviewedBy, string> = {
  editor: "Written and checked by an editor.",
  approved: "Written automatically from the project’s own page, then approved by an editor.",
  ai: "Written by AI from the project’s own page and checked by automatic rules. No person has reviewed it yet.",
  template: "Built automatically from the project’s repository details. No person has reviewed it yet.",
};

export async function generateStaticParams() {
  const directory = await getDirectory();
  return directory.status === "ready" ? directory.tools.map(({ slug }) => ({ slug })) : [];
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const directory = await getDirectory();
  const tool = directory.status === "ready" ? directory.tools.find((item) => item.slug === slug) : undefined;
  if (!tool) return {};
  const title = `${tool.name}: what it does, pricing, and limits`;
  return {
    title,
    description: tool.oneLiner,
    alternates: { canonical: `/tools/${tool.slug}` },
    openGraph: { title, description: tool.oneLiner, type: "article" },
  };
}

function structuredData(tool: Tool) {
  return JSON.stringify({
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: tool.name,
    applicationCategory: tool.category,
    description: tool.oneLiner,
    url: tool.officialUrl,
    ...(tool.pricing?.model === "free" ? { offers: { "@type": "Offer", price: "0", priceCurrency: "USD" } } : {}),
  }).replace(/</g, "\\u003c");
}

export default async function ToolPage({ params }: Props) {
  const { slug } = await params;
  const directory = await getDirectory();
  if (directory.status === "error") return <Unavailable message={directory.message} />;
  const tool = directory.tools.find((item) => item.slug === slug);
  if (!tool) notFound();
  const { pricing, signals, repo, hackerNews } = tool;
  const topics = usefulTopics(tool).slice(0, 10);
  const related = relatedTools(tool, directory.tools);
  const categorySlug = directory.categories.find((category) => category.name === tool.category)?.slug;

  return (
    <main id="main" className="page-main detail-page">
      <DirectoryNotice mode={directory.mode} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: structuredData(tool) }} />
      <p className="breadcrumb">
        <Link href="/explore">All tools</Link> / {categorySlug ? <Link href={`/categories/${categorySlug}`}>{tool.category}</Link> : tool.category}
      </p>
      <section className="detail-hero">
        <ToolIcon name={tool.name} signals={signals} large />
        <div>
          <h1>{tool.name}</h1>
          <p className="detail-lede">{tool.oneLiner}</p>
        </div>
        <div className="detail-actions">
          <a className="button button-primary" href={tool.officialUrl} target="_blank" rel="noopener noreferrer">
            Visit {tool.name} <span aria-hidden="true">↗</span>
          </a>
          <ToolActions slug={tool.slug} name={tool.name} labelled />
        </div>
      </section>

      <div className="detail-layout">
        <div className="detail-content">
          <section className="detail-block"><h2>What it does</h2><p>{tool.description}</p></section>
          {tool.audience && <section className="detail-block"><h2>Best for</h2><p>{tool.audience}</p></section>}
          {tool.useCases.length > 0 && (
            <section className="detail-block">
              <h2>Use it to</h2>
              <ul className="use-case-list">{tool.useCases.map((useCase) => <li key={useCase}>{useCase}</li>)}</ul>
            </section>
          )}
          {tool.limitations && <section className="detail-block limitation-block"><h2>Limitations</h2><p>{tool.limitations}</p></section>}
          {topics.length > 0 && (
            <section className="detail-block">
              <h2>Topics</h2>
              <div className="chip-row">
                {topics.map((topic) => <Link key={topic} className="chip" href={`/explore?q=${encodeURIComponent(topic.replace(/-/g, " "))}`}>{topic.replace(/-/g, " ")}</Link>)}
              </div>
            </section>
          )}
          <p className="provenance">
            {PROVENANCE[tool.reviewedBy]} <Link href="/how-it-works">How listings are made</Link>
          </p>
        </div>
        <aside className="detail-aside">
          <div className="aside-card">
            <h2>Pricing</h2>
            {pricing ? (
              <>
                <p className="aside-figure">{PRICING_LABELS[pricing.model]}</p>
                <p>{formatPrice(pricing)}. Checked {formatDate(pricing.checkedAt)}.</p>
                <a href={pricing.sourceUrl} target="_blank" rel="noopener noreferrer">See the source ↗</a>
              </>
            ) : (
              <>
                <p>We have no recent price check for this tool.</p>
                <a href={tool.officialUrl} target="_blank" rel="noopener noreferrer">Check the official site ↗</a>
              </>
            )}
          </div>
          {signals && (
            <div className="aside-card">
              <h2>GitHub activity</h2>
              <dl className="fact-list">
                <div><dt>Total stars</dt><dd>{formatNumber(signals.stars)}</dd></div>
                <div>
                  <dt>{signals.gainedOverDays ? `Last ${signals.gainedOverDays} days` : "Last 7 days"}</dt>
                  <dd>{signals.starsGained !== null ? formatGain(signals.starsGained) : "Collecting"}</dd>
                </div>
                {signals.repoUpdatedAt && <div><dt>Last updated</dt><dd title={formatDate(signals.repoUpdatedAt)}>{formatAge(signals.repoUpdatedAt)}</dd></div>}
                {repo?.createdAt && <div><dt>First released</dt><dd>{formatDate(repo.createdAt)}</dd></div>}
                {repo?.language && <div><dt>Main language</dt><dd>{repo.language}</dd></div>}
                <div><dt>Licence</dt><dd>{repo?.license ?? "See repository"}</dd></div>
              </dl>
              <a href={signals.repositoryUrl} target="_blank" rel="noopener noreferrer">View repository ↗</a>
            </div>
          )}
          <div className="aside-card source-card">
            <h2>Sources</h2>
            <ul>
              {tool.sources.map((source) => (
                <li key={`${source.url}-${source.label}`}>
                  <a href={source.url} target="_blank" rel="noopener noreferrer">{source.label} ↗</a>
                  <small>{source.verifiedAt ? `Checked ${formatDate(source.verifiedAt)}` : "Not checked yet"}</small>
                </li>
              ))}
              {hackerNews && <li><small>{formatNumber(hackerNews.points)} points on Hacker News</small></li>}
            </ul>
          </div>
          <Link href={`/suggest?tool=${encodeURIComponent(tool.name)}&url=${encodeURIComponent(tool.officialUrl)}`} className="report-link">
            Report a mistake
          </Link>
        </aside>
      </div>
      {related.length > 0 && (
        <section className="related" aria-labelledby="related-title">
          <div className="section-heading">
            <h2 id="related-title">Similar tools</h2>
            <Link className="text-link" href={compareHref([tool.slug, ...related.slice(0, 2).map((item) => item.slug)])}>
              Compare with {related.slice(0, 2).map((item) => item.name).join(" and ")} <span aria-hidden="true">→</span>
            </Link>
          </div>
          <div className="tool-grid">{related.map((item) => <ToolCard key={item.slug} tool={summarize(item)} />)}</div>
        </section>
      )}
    </main>
  );
}
