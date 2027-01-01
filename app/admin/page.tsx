import type { Metadata } from "next";
import { AdminDashboard } from "@/components/AdminDashboard";

export const metadata: Metadata = {
  title: "Admin workspace",
  robots: { index: false, follow: false },
};

export default function AdminPage() {
  return (
    <main id="main" className="page-main admin-page">
      <section className="page-intro"><h1>Admin</h1></section>
      <AdminDashboard />
    </main>
  );
}
