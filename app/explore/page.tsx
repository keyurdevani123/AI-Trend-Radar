import type { Metadata } from "next";
import { DirectoryNotice } from "@/components/DirectoryNotice";
import { ExploreClient } from "@/components/ExploreClient";
import { Unavailable } from "@/components/Unavailable";
import { summarize } from "@/lib/search";
import { getDirectory } from "@/lib/server/directory";

export const metadata: Metadata = {
  title: "Explore AI tools by task, category, and price",
  description: "Search AI tools by name or describe your task in plain words. Filter by category and checked pricing.",
  alternates: { canonical: "/explore" },
};

type Params = Record<"q" | "category" | "pricing" | "sort", string | string[] | undefined>;

export default async function ExplorePage({ searchParams }: { searchParams: Promise<Params> }) {
  const params = await searchParams;
  const directory = await getDirectory();
  if (directory.status === "error") return <Unavailable message={directory.message} />;
  const read = (key: keyof Params) => {
    const value = params[key];
    return typeof value === "string" ? value.slice(0, 120) : "";
  };

  return (
    <main id="main" className="page-main">
      <DirectoryNotice mode={directory.mode} />
      <section className="page-intro">
        <h1>Explore AI tools</h1>
        <p>Type a tool’s name, or describe what you want to get done.</p>
      </section>
      <section className="section-wrap explore-section" aria-label="AI tool directory">
        <ExploreClient
          tools={directory.tools.map(summarize)}
          categories={directory.categories}
          initial={{ q: read("q"), category: read("category"), pricing: read("pricing"), sort: read("sort") }}
        />
      </section>
    </main>
  );
}
