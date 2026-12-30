import type { Metadata } from "next";
import { DirectoryNotice } from "@/components/DirectoryNotice";
import { TrackClient } from "@/components/TrackClient";
import { getDirectory, trendLists } from "@/lib/server/directory";

export const revalidate = 300;

export const metadata: Metadata = {
  title: "Track new, popular, and rising AI tools",
  description:
    "Discover newly added AI tools and learn how source-specific popularity and growth signals are tracked without mixing incomparable metrics.",
};

export default async function TrackPage() {
  const directory = await getDirectory();
  if (directory.status === "error") {
    return (
      <main id="main" className="page-main">
        <section className="page-intro">
          <p className="eyebrow eyebrow-dark">TRACKER UNAVAILABLE</p>
          <h1>Trend data couldn’t be loaded.</h1>
          <p>{directory.message}</p>
        </section>
      </main>
    );
  }
  const trends = trendLists(directory);

  return (
    <main id="main" className="page-main">
      <DirectoryNotice mode={directory.mode} />
      <section className="page-intro">
        <p className="eyebrow eyebrow-dark">DISCOVERY SIGNALS</p>
        <h1>Track what’s changing</h1>
        <p>See what was added and which published tools show comparable source activity. Every signal names its source and measurement window.</p>
      </section>
      <section className="section-wrap track-section" aria-label="New, popular, and rising tools">
        <TrackClient
          tools={directory.tools}
          snapshots={directory.snapshots}
          popular={trends.popular}
          rising={trends.rising}
        />
      </section>
    </main>
  );
}
