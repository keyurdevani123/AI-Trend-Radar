import type { Metadata } from "next";
import { DirectoryNotice } from "@/components/DirectoryNotice";
import { ExploreClient } from "@/components/ExploreClient";
import { getDirectory } from "@/lib/server/directory";

export const revalidate = 300;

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
  const directory = await getDirectory();
  if (directory.status === "error") {
    return (
      <main id="main" className="page-main">
        <section className="page-intro">
          <p className="eyebrow eyebrow-dark">DIRECTORY UNAVAILABLE</p>
          <h1>Search is temporarily unavailable.</h1>
          <p>{directory.message}</p>
        </section>
      </main>
    );
  }

  return (
    <main id="main" className="page-main">
      <DirectoryNotice mode={directory.mode} />
      <section className="page-intro">
        <p className="eyebrow eyebrow-dark">THE DIRECTORY</p>
        <h1>Explore AI tools</h1>
        <p>Search tasks, compare category and verified pricing, then open the evidence before deciding what fits.</p>
      </section>
      <section className="section-wrap explore-section" aria-label="AI tool directory">
        <ExploreClient
          tools={directory.tools}
          categories={directory.categories}
          initialQuery={params.q}
          initialCategory={params.category}
        />
      </section>
    </main>
  );
}
