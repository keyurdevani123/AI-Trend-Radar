import Link from "next/link";
import type { Tool } from "@/lib/catalog";

export function ToolCard({ tool }: { tool: Tool }) {
  return (
    <article className="tool-card">
      <div className="tool-card-top">
        <span className="category-label">{tool.category}</span>
        <span className="curated-label">Curated</span>
      </div>
      <h3>
        <Link href={`/tools/${tool.slug}`}>{tool.name}</Link>
      </h3>
      <p>{tool.oneLiner}</p>
      <Link className="text-link" href={`/tools/${tool.slug}`}>
        See use cases and sources <span aria-hidden="true">→</span>
      </Link>
    </article>
  );
}
