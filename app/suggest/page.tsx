import type { Metadata } from "next";
import { SubmissionForm } from "@/components/SubmissionForm";

export const metadata: Metadata = {
  title: "Suggest an AI tool",
  description: "Suggest an AI tool for the AI Trend Radar directory, or report a mistake.",
  robots: { index: false, follow: true },
};

export default async function SuggestPage({
  searchParams,
}: {
  searchParams: Promise<{ tool?: string; url?: string }>;
}) {
  const params = await searchParams;
  return (
    <main id="main" className="page-main suggest-page">
      <section className="page-intro suggest-intro">
        <h1>Know a useful tool?</h1>
        <p>Send the link and we’ll check it. You can also report a mistake in a listing here.</p>
      </section>
      <section className="suggest-content">
        <div className="suggest-note">
          <h2>What gets listed</h2>
          <ul>
            <li>A working AI tool with its own website or GitHub repository</li>
            <li>A clear task it helps with</li>
            <li>Facts we can check on a public page</li>
          </ul>
          <p>Nobody can pay for a listing or a better position.</p>
        </div>
        <SubmissionForm
          initialName={params.tool?.slice(0, 100)}
          initialUrl={params.url?.slice(0, 500)}
        />
      </section>
    </main>
  );
}
