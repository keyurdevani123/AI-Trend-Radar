import type { Metadata } from "next";
import { AdminInbox } from "@/components/AdminInbox";
import { GithubCandidateInbox } from "@/components/GithubCandidateInbox";

export const metadata: Metadata = {
  title: "Suggestion review",
  robots: { index: false, follow: false },
};

export default function AdminPage() {
  return (
    <main id="main" className="page-main admin-page">
      <section className="page-intro">
        <p className="eyebrow eyebrow-dark">PRIVATE WORKSPACE</p>
        <h1>Suggestion review</h1>
        <p>Review incoming tool suggestions. Approved items still need editorial verification before being added to the public directory.</p>
      </section>
      <section className="admin-section">
        <AdminInbox />
        <GithubCandidateInbox />
      </section>
    </main>
  );
}
