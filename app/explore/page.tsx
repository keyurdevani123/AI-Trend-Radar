import type { Metadata } from "next";
import { ExploreClient } from "@/components/ExploreClient";

export const metadata: Metadata = {
  title: "Explore AI tools by task and category",
  description:
    "Search a curated AI tool directory by name, use case, or category. Review limitations and visit official product sources.",
};

export default async function ExplorePage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; category?: string }>;
}) {
  const params = await searchParams;

  return (
    <main id="main" className="page-main">
      <section className="page-intro">
        <p className="eyebrow eyebrow-dark">THE DIRECTORY</p>
        <h1>Explore AI tools</h1>
        <p>Search by name or describe the task you want help with. Each listing includes use cases, limitations, and an official source.</p>
      </section>
      <section className="section-wrap explore-section" aria-label="AI tool directory">
        <ExploreClient initialQuery={params.q} initialCategory={params.category} />
      </section>
    </main>
  );
}
