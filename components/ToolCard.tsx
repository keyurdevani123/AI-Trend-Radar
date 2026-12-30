import Link from "next/link";
import type { Tool } from "@/lib/catalog";

export function ToolCard({ tool }: { tool: Tool }) {
  const priceLabel = tool.pricing
    ? `${tool.pricing.label}${tool.pricing.amount !== null && tool.pricing.currency
      ? ` · ${new Intl.NumberFormat("en-IN", {
          style: "currency",
          currency: tool.pricing.currency,
          maximumFractionDigits: 2,
        }).format(tool.pricing.amount)}${tool.pricing.period ? `/${tool.pricing.period}` : ""}`
      : ""}`
    : "Pricing not verified";

  return (
    <article className="tool-card">
      <div className="tool-card-top">
        <span className="category-label">{tool.category}</span>
        <span className={`pricing-label${tool.pricing ? " verified" : ""}`}>
          {priceLabel}
        </span>
      </div>
      <h3>
        <Link href={`/tools/${tool.slug}`}>{tool.name}</Link>
      </h3>
      <p>{tool.oneLiner}</p>
      <p className="tool-card-evidence">
        {tool.pricing
          ? `Pricing checked ${new Date(tool.pricing.checkedAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })}`
          : tool.sources.some((source) => source.verifiedAt)
            ? "Source verification dated"
            : "Official link supplied · not independently checked"}
      </p>
      <Link className="text-link" href={`/tools/${tool.slug}`}>
        View details & sources <span aria-hidden="true">→</span>
      </Link>
    </article>
  );
}
