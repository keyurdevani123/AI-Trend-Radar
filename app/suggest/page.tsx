import type { Metadata } from "next";
import { SubmissionForm } from "@/components/SubmissionForm";

export const metadata: Metadata = {
  title: "Suggest an AI tool",
  description: "Suggest an AI product for human review in the AI Trend Radar directory.",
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
        <p className="eyebrow eyebrow-dark">HELP IMPROVE THE DIRECTORY</p>
        <h1>Know a useful tool?</h1>
        <p>Send it our way. Every suggestion is reviewed by a person before it can appear in the directory.</p>
      </section>
      <section className="suggest-content">
        <div className="suggest-note">
          <span className="suggest-icon" aria-hidden="true">✳</span>
          <h2>What makes a useful suggestion?</h2>
          <ul>
            <li>A real product with an official website</li>
            <li>A clear use case for a specific kind of work</li>
            <li>Details we can verify from public sources</li>
          </ul>
          <p>We don’t accept paid placement for organic rankings.</p>
        </div>
        <SubmissionForm
          initialName={params.tool?.slice(0, 100)}
          initialUrl={params.url?.slice(0, 500)}
        />
      </section>
    </main>
  );
}
