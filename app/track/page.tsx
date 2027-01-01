import type { Metadata } from "next";
import { DirectoryNotice } from "@/components/DirectoryNotice";
import { TrackClient } from "@/components/TrackClient";
import { Unavailable } from "@/components/Unavailable";
import { formatDate } from "@/lib/format";
import { getDirectory } from "@/lib/server/directory";
import { LIST_NAMES, rankedList } from "@/lib/signals";

export const revalidate = 1800;

export const metadata: Metadata = {
  title: "New, popular, and rising AI tools",
  description: "See newly added AI tools, the most starred projects, and the fastest growing ones over the last seven days.",
  alternates: { canonical: "/track" },
};

const ROWS = 30;

export default async function TrackPage() {
  const directory = await getDirectory();
  if (directory.status === "error") return <Unavailable message={directory.message} />;
  const now = new Date();
  const lists = LIST_NAMES.map((name) => {
    const list = rankedList(name, directory.tools, now);
    return {
      ...list,
      tools: list.tools.slice(0, ROWS).map(({ slug, name: toolName, category, oneLiner, addedAt, signals, repo }) => ({
        slug, name: toolName, category, oneLiner, addedAt, signals, repo: repo && { ...repo, topics: [] },
      })),
    };
  });

  return (
    <main id="main" className="page-main">
      <DirectoryNotice mode={directory.mode} />
      <section className="page-intro">
        <h1>New, popular, and rising</h1>
        <p>
          Counts are collected from GitHub twice a day.
          {directory.measuredAt && ` Last collected ${formatDate(directory.measuredAt)}.`}
        </p>
      </section>
      <section className="section-wrap page-section"><TrackClient lists={lists} /></section>
    </main>
  );
}
