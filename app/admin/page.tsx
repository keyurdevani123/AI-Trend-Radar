import type { Metadata } from "next";
import { AdminDashboard } from "@/components/AdminDashboard";

export const metadata: Metadata = {
  title: "Admin workspace",
  description: "Private catalog, evidence, and community-submission administration.",
  robots: { index: false, follow: false },
};

export default function AdminPage() {
  return (
    <main id="main" className="page-main admin-page">
      <section className="page-intro">
        <p className="eyebrow eyebrow-dark">PRIVATE WORKSPACE</p>
        <h1>Admin workspace</h1>
        <p>Manage catalog profiles, evidence, pricing reviews, community suggestions, and GitHub-discovered leads. Public claims stay tied to sources you have checked.</p>
      </section>
      <AdminDashboard />
    </main>
  );
}
