import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ToolCard } from "@/components/ToolCard";
import { Unavailable } from "@/components/Unavailable";
import { summarize } from "@/lib/search";
import { getDirectory } from "@/lib/server/directory";
import { popularTools } from "@/lib/signals";

export const revalidate = 1800;

type Props = { params: Promise<{ slug: string }> };

export async function generateStaticParams() {
  const directory = await getDirectory();
  return directory.status === "ready" ? directory.categories.map(({ slug }) => ({ slug })) : [];
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const directory = await getDirectory();
  const category = directory.status === "ready" ? directory.categories.find((item) => item.slug === slug) : undefined;
  if (!category) return {};
  return {
    title: `AI tools for ${category.name}`,
    description: `Compare ${category.toolCount} AI tools for ${category.name}: what each does, who it suits, its limits, and its sources.`,
    alternates: { canonical: `/categories/${slug}` },
  };
}

export default async function CategoryPage({ params }: Props) {
  const { slug } = await params;
  const directory = await getDirectory();
  if (directory.status === "error") return <Unavailable message={directory.message} />;
  const category = directory.categories.find((item) => item.slug === slug);
  if (!category) notFound();
  const tools = directory.tools.filter((tool) => tool.category === category.name);
  const ranked = popularTools(tools);
  const others = tools.filter((tool) => !tool.signals);

  return (
    <main id="main" className="page-main">
      <section className="page-intro">
        <p className="breadcrumb"><Link href="/explore">All tools</Link> / {category.name}</p>
        <h1>{category.name}</h1>
        <p>{category.description}</p>
      </section>
      <section className="section-wrap page-section" aria-label={`${category.name} tools`}>
        <div className="tool-grid">{[...others, ...ranked].map((tool) => <ToolCard key={tool.slug} tool={summarize(tool)} />)}</div>
      </section>
    </main>
  );
}
