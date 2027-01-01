"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { compareHref, MAX_COMPARE } from "@/lib/compare";
import { setList } from "@/lib/shortlist";

/** Adds a tool to the comparison. The address holds the choice, so a comparison can be shared as a link. */
export function ComparePicker({ selected, options }: { selected: string[]; options: { slug: string; name: string; category: string }[] }) {
  const router = useRouter();
  const key = selected.join(",");
  useEffect(() => { if (key) setList("compare", key.split(",")); }, [key]);
  if (selected.length >= MAX_COMPARE) return null;

  const groups = Map.groupBy
    ? Map.groupBy(options, (option) => option.category)
    : new Map([["Tools", options]]);
  return (
    <label className="select-field compare-picker">
      <span className="sr-only">Add a tool to compare</span>
      <select value="" onChange={(event) => router.push(compareHref([...selected, event.target.value]))}>
        <option value="" disabled>{selected.length ? "Add another tool…" : "Choose the first tool…"}</option>
        {[...groups].map(([category, items]) => (
          <optgroup key={category} label={category}>
            {items.map((item) => <option key={item.slug} value={item.slug}>{item.name}</option>)}
          </optgroup>
        ))}
      </select>
    </label>
  );
}

/** Removing goes through the stored list too; otherwise the last tool would come back on the next visit. */
export function CompareRemove({ slug, name, selected }: { slug: string; name: string; selected: string[] }) {
  const router = useRouter();
  return (
    <button type="button" className="text-button" aria-label={`Remove ${name}`} onClick={() => {
      const left = selected.filter((item) => item !== slug);
      setList("compare", left);
      router.push(compareHref(left));
    }}>Remove</button>
  );
}
