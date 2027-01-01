"use client";

import { Icon } from "@/components/Icon";
import { toggle, useList } from "@/lib/shortlist";

/** Save and compare buttons. `labelled` shows the words next to the icons. */
export function ToolActions({ slug, name, labelled = false }: { slug: string; name: string; labelled?: boolean }) {
  const saved = useList("saved").includes(slug);
  const compared = useList("compare").includes(slug);
  return (
    <span className={`tool-actions${labelled ? " labelled" : ""}`}>
      <button type="button" aria-pressed={saved} aria-label={`Save ${name}`} title={saved ? "Saved" : "Save"} onClick={() => toggle("saved", slug)}>
        <Icon name="heart" filled={saved} />{labelled && (saved ? "Saved" : "Save")}
      </button>
      <button type="button" aria-pressed={compared} aria-label={`Compare ${name}`} title={compared ? "Added to compare" : "Compare"} onClick={() => toggle("compare", slug)}>
        <Icon name={compared ? "check" : "compare"} />{labelled && (compared ? "Added to compare" : "Compare")}
      </button>
    </span>
  );
}
