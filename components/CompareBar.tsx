"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { compareHref, MAX_COMPARE } from "@/lib/compare";
import { setList, useList } from "@/lib/shortlist";

/** Appears once a tool is picked for comparison, on every page except the comparison itself. */
export function CompareBar() {
  const slugs = useList("compare");
  const pathname = usePathname();
  if (slugs.length === 0 || pathname === "/compare") return null;
  return (
    <div className="compare-bar" role="region" aria-label="Tools to compare">
      <span aria-live="polite">{slugs.length === 1 ? "1 tool picked. Add another to compare." : `${slugs.length} of ${MAX_COMPARE} tools picked`}</span>
      <button type="button" onClick={() => setList("compare", [])}>Clear</button>
      <Link className="button button-light" href={compareHref(slugs)}>Compare</Link>
    </div>
  );
}
