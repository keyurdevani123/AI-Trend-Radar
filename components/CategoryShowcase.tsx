"use client";

import Link from "next/link";
import { useState } from "react";
import { ToolCard, type CardTool } from "@/components/ToolCard";

export type ShowcaseCategory = { slug: string; name: string; description: string; toolCount: number; tools: CardTool[] };

/** Switches between categories in place, so visitors can look around without loading pages. */
export function CategoryShowcase({ categories }: { categories: ShowcaseCategory[] }) {
  const [active, setActive] = useState(categories[0]?.slug);
  const category = categories.find((item) => item.slug === active) ?? categories[0];
  if (!category) return null;
  return (
    <>
      <div className="chip-row" role="group" aria-label="Choose a category">
        {categories.map((item) => (
          <button key={item.slug} type="button" className="chip" aria-pressed={item.slug === category.slug} onClick={() => setActive(item.slug)}>
            {item.name} <small>{item.toolCount}</small>
          </button>
        ))}
      </div>
      <div className="tool-grid">{category.tools.map((tool) => <ToolCard key={tool.slug} tool={tool} />)}</div>
      <p className="showcase-more">
        <Link className="text-link" href={`/categories/${category.slug}`}>
          {category.toolCount === 1 ? `Open ${category.name}` : `See all ${category.toolCount} in ${category.name}`} <span aria-hidden="true">→</span>
        </Link>
      </p>
    </>
  );
}
