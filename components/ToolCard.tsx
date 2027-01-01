import Link from "next/link";
import { formatCount, formatDate, formatGain, formatPrice, PRICING_LABELS } from "@/lib/format";
import type { ToolSummary } from "@/lib/search";

export function ToolCard({ tool }: { tool: Omit<ToolSummary, "keywords"> }) {
  const { signals, pricing } = tool;
  return (
    <article className="tool-card">
      <div className="tool-card-top">
        <span className="category-label">{tool.category}</span>
        <span
          className={`pricing-label${pricing ? " verified" : ""}`}
          title={pricing ? `${formatPrice(pricing)}, checked ${formatDate(pricing.checkedAt)}` : "No current price check is stored"}
        >
          {pricing ? PRICING_LABELS[pricing.model] : "Price unverified"}
        </span>
      </div>
      <h3><Link href={`/tools/${tool.slug}`}>{tool.name}</Link></h3>
      <p>{tool.oneLiner}</p>
      <p className="tool-card-meta">
        {signals ? (
          <>
            <span>★ {formatCount(signals.stars)}<span className="sr-only"> GitHub stars</span></span>
            {signals.starsGained !== null && signals.starsGained > 0 && (
              <span className="gain">{formatGain(signals.starsGained)} in {signals.gainedOverDays} days</span>
            )}
          </>
        ) : <span>Added {formatDate(tool.addedAt)}</span>}
      </p>
    </article>
  );
}
