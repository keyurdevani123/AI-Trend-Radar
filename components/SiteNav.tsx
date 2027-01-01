"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon } from "@/components/Icon";
import { compareHref } from "@/lib/compare";
import { useList } from "@/lib/shortlist";

export function SiteNav() {
  const pathname = usePathname();
  const saved = useList("saved").length;
  const compare = useList("compare");
  const current = (path: string) => (pathname === path ? "page" as const : undefined);
  return (
    <>
      {/* Home and Explore already have a large search box. */}
      {pathname !== "/" && pathname !== "/explore" && (
        <form className="header-search" action="/explore" role="search">
          <Icon name="search" />
          <input name="q" type="search" placeholder="Search tools" aria-label="Search AI tools" />
        </form>
      )}
      <nav aria-label="Main navigation">
        <Link href="/explore" aria-current={current("/explore")}>Explore</Link>
        <Link href="/track" aria-current={current("/track")}>Trending</Link>
        <Link href={compareHref(compare)} aria-current={current("/compare")}>Compare</Link>
        {/* A full page load, so the filter also applies when Explore is already open. */}
        <a href="/explore?saved=1" aria-label={`Saved tools: ${saved}`}>Saved{saved > 0 && <span className="nav-count">{saved}</span>}</a>
        <Link className="nav-cta" href="/suggest">Suggest a tool</Link>
      </nav>
    </>
  );
}
