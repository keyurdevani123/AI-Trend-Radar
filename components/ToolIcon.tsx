"use client";

import { useState } from "react";
import type { Signals } from "@/lib/catalog";

/** The project's GitHub picture, or its first letter when there is no public repository. */
export function ToolIcon({ name, signals, large = false }: { name: string; signals: Pick<Signals, "repositoryUrl"> | null; large?: boolean }) {
  const [failed, setFailed] = useState(false);
  const owner = signals?.repositoryUrl.match(/^https:\/\/github\.com\/([A-Za-z0-9-]+)\//)?.[1];
  const size = large ? 64 : 36;
  return (
    <span className={`tool-icon${large ? " large" : ""}`} aria-hidden="true">
      {owner && !failed ? (
        // A plain image keeps the site inside the free plan's image-processing limit.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={`https://github.com/${owner}.png?size=${size * 2}`} alt="" width={size} height={size}
          loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => setFailed(true)} />
      ) : name.charAt(0).toUpperCase()}
    </span>
  );
}
