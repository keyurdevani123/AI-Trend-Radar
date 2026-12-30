import type { Metadata } from "next";
import { TrackClient } from "@/components/TrackClient";

export const metadata: Metadata = {
  title: "Track new, popular, and rising AI tools",
  description:
    "Discover newly added AI tools and learn how source-specific popularity and growth signals are tracked without mixing incomparable metrics.",
};

export default function TrackPage() {
  return (
    <main id="main" className="page-main">
      <section className="page-intro">
        <p className="eyebrow eyebrow-dark">DISCOVERY SIGNALS</p>
        <h1>Track what’s changing</h1>
        <p>Separate directory updates from product popularity. Every trend needs a source, a time window, and enough comparable history.</p>
      </section>
      <section className="section-wrap track-section" aria-label="New, popular, and rising tools">
        <TrackClient />
      </section>
    </main>
  );
}
