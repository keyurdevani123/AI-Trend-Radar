import Link from "next/link";
import { ToolActions } from "@/components/ToolActions";
import { ToolIcon } from "@/components/ToolIcon";
import { formatAge, formatCount, formatDate, formatGain, formatPrice, PRICING_LABELS } from "@/lib/format";
import type { ToolSummary } from "@/lib/search";

export type CardTool = Omit<ToolSummary, "keywords" | "useCases">;

export function ToolCard({ tool }: { tool: CardTool }) {
  const { signals, pricing, repo } = tool;
  return (
    <article className="tool-card">
      <div className="tool-card-top">
        <ToolIcon name={tool.name} signals={signals} />
        <div>
          <h3><Link href={`/tools/${tool.slug}`}>{tool.name}</Link></h3>
          <p className="tool-card-category">{tool.category}</p>
        </div>
        <ToolActions slug={tool.slug} name={tool.name} />
      </div>
      <p className="tool-card-text">{tool.oneLiner}</p>
      <ul className="tag-list">
        <li className={pricing ? "good" : ""} title={pricing ? `${formatPrice(pricing)}, checked ${formatDate(pricing.checkedAt)}` : "No current price check is stored"}>
          {pricing ? PRICING_LABELS[pricing.model] : "Price not checked"}
        </li>
        {repo?.license && <li title="Open-source licence">{repo.license}</li>}
        {repo?.language && <li title="Main programming language">{repo.language}</li>}
      </ul>
      <p className="tool-card-meta">
        {signals ? (
          <>
            <span>★ {formatCount(signals.stars)}<span className="sr-only"> GitHub stars</span></span>
            {signals.starsGained !== null && signals.starsGained > 0 && (
              <span className="gain">{formatGain(signals.starsGained)} in {signals.gainedOverDays} days</span>
            )}
            {signals.repoUpdatedAt && <span suppressHydrationWarning>Updated {formatAge(signals.repoUpdatedAt)}</span>}
          </>
        ) : <span>Added {formatDate(tool.addedAt)}</span>}
      </p>
    </article>
  );
}
