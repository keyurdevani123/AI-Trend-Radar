"use client";

import { useCallback, useState, type FormEvent } from "react";
import { AdminCatalog } from "@/components/AdminCatalog";
import { AdminInbox } from "@/components/AdminInbox";
import { GithubCandidateInbox } from "@/components/GithubCandidateInbox";

type AdminView = "overview" | "catalog" | "suggestions" | "candidates";
type Overview = {
  tools: { total: number; drafts: number; published: number; disabled: number };
  categories: number;
  pendingSubmissions: number;
  pendingCandidates: number;
  sources: { total: number; verified: number; needsReview: number };
  pricing: { current: number; expired: number };
  metricSnapshots: number;
  latestMetricAt: string | null;
};

const sections: { id: AdminView; label: string }[] = [
  { id: "overview", label: "Overview" },
  { id: "catalog", label: "Tool catalog" },
  { id: "suggestions", label: "Suggestions" },
  { id: "candidates", label: "GitHub leads" },
];

function formatDate(value: string | null) {
  if (!value) return "No snapshots yet";
  return new Date(value).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });
}

export function AdminDashboard() {
  const [token, setToken] = useState("");
  const [authenticated, setAuthenticated] = useState(false);
  const [overview, setOverview] = useState<Overview | null>(null);
  const [view, setView] = useState<AdminView>("overview");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  const refreshOverview = useCallback(async () => {
    if (!token) return;
    try {
      const response = await fetch("/api/admin/overview", {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Could not refresh overview.");
      setOverview(result);
      setMessage("");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not refresh overview.");
    }
  }, [token]);

  async function unlockAdmin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/admin/overview", {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Could not open the admin workspace.");
      setOverview(result);
      setAuthenticated(true);
      setView("overview");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not open the admin workspace.");
      setAuthenticated(false);
      setOverview(null);
    } finally {
      setBusy(false);
    }
  }

  function lockAdmin() {
    setToken("");
    setAuthenticated(false);
    setOverview(null);
    setView("overview");
    setMessage("");
  }

  return (
    <div className="admin-workspace">
      {!authenticated ? (
        <section className="admin-access-card" aria-labelledby="admin-access-title">
          <span className="admin-access-mark" aria-hidden="true">✳</span>
          <p className="eyebrow eyebrow-dark">OWNER ACCESS</p>
          <h2 id="admin-access-title">Open your private workspace</h2>
          <p>Use the <code>ADMIN_API_TOKEN</code> configured on your server. This is not your Supabase password or service-role key.</p>
          <form className="admin-access-form" onSubmit={unlockAdmin}>
            <label htmlFor="admin-api-token">Admin API token</label>
            <input
              id="admin-api-token"
              type="password"
              autoComplete="current-password"
              value={token}
              onChange={(event) => setToken(event.target.value)}
              required
            />
            <button className="button button-primary" disabled={busy || !token}>
              {busy ? "Checking access…" : "Unlock admin"}
            </button>
          </form>
          <p className="admin-access-hint">The token stays in this page’s memory and is cleared when you lock the workspace or reload.</p>
          {message && <p className="admin-message" role="alert">{message}</p>}
        </section>
      ) : (
        <>
          <div className="admin-workspace-topline">
            <div>
              <span className="admin-live-indicator" />
              <span>Private workspace unlocked</span>
            </div>
            <div>
              <button className="button button-secondary" type="button" disabled={busy} onClick={() => void refreshOverview()}>
                Refresh data
              </button>
              <button className="admin-lock-button" type="button" onClick={lockAdmin}>Lock workspace</button>
            </div>
          </div>
          <nav className="admin-nav" aria-label="Admin sections">
            {sections.map((section) => (
              <button
                key={section.id}
                type="button"
                aria-pressed={view === section.id}
                className={view === section.id ? "active" : ""}
                onClick={() => setView(section.id)}
              >
                {section.label}
                {section.id === "suggestions" && overview && overview.pendingSubmissions > 0 && <span>{overview.pendingSubmissions}</span>}
                {section.id === "candidates" && overview && overview.pendingCandidates > 0 && <span>{overview.pendingCandidates}</span>}
              </button>
            ))}
          </nav>
          {message && <p className="admin-message" role="status">{message}</p>}

          {view === "overview" && overview && (
            <section className="admin-overview" aria-labelledby="admin-overview-title">
              <div className="admin-overview-heading">
                <div>
                  <p className="eyebrow eyebrow-dark">YOUR OPERATIONS</p>
                  <h2 id="admin-overview-title">Good work starts with trusted data.</h2>
                  <p>Review queues, public profiles, and evidence health in one place.</p>
                </div>
                <button className="button button-primary" type="button" onClick={() => setView("catalog")}>Manage tool catalog <span aria-hidden="true">→</span></button>
              </div>
              <div className="admin-stat-grid">
                <button type="button" className="admin-stat-card" onClick={() => setView("catalog")}>
                  <span>Published tools</span><strong>{overview.tools.published}</strong><small>{overview.tools.drafts} drafts · {overview.tools.disabled} disabled</small>
                </button>
                <button type="button" className="admin-stat-card" onClick={() => setView("catalog")}>
                  <span>Sources checked</span><strong>{overview.sources.verified}<small> / {overview.sources.total}</small></strong><small>{overview.sources.needsReview} still need review</small>
                </button>
                <button type="button" className="admin-stat-card" onClick={() => setView("catalog")}>
                  <span>Current pricing facts</span><strong>{overview.pricing.current}</strong><small>{overview.pricing.expired} expired facts</small>
                </button>
                <button type="button" className="admin-stat-card" onClick={() => setView("suggestions")}>
                  <span>Pending suggestions</span><strong>{overview.pendingSubmissions}</strong><small>Human review required</small>
                </button>
                <button type="button" className="admin-stat-card" onClick={() => setView("candidates")}>
                  <span>GitHub leads</span><strong>{overview.pendingCandidates}</strong><small>Candidate leads · not published tools</small>
                </button>
                <div className="admin-stat-card static">
                  <span>Comparable metric snapshots</span><strong>{overview.metricSnapshots}</strong><small>Latest: {formatDate(overview.latestMetricAt)}</small>
                </div>
              </div>
              <div className="admin-health-grid">
                <article className="admin-health-card">
                  <span className="admin-health-icon" aria-hidden="true">✓</span>
                  <div><h3>Evidence before claims</h3><p>Publishing requires a verified official source. Pricing facts require a verified source and a short expiry.</p></div>
                </article>
                <article className="admin-health-card">
                  <span className="admin-health-icon" aria-hidden="true">↗</span>
                  <div><h3>Trend data stays honest</h3><p>Candidate stars are not product popularity. Public trends need verified links and comparable snapshots.</p></div>
                </article>
              </div>
              <p className="admin-overview-footnote">{overview.tools.total} tool profiles across {overview.categories} active categories.</p>
            </section>
          )}
          {view === "catalog" && <AdminCatalog token={token} onChanged={() => void refreshOverview()} />}
          {view === "suggestions" && <AdminInbox token={token} onChanged={() => void refreshOverview()} />}
          {view === "candidates" && <GithubCandidateInbox token={token} onChanged={() => void refreshOverview()} />}
        </>
      )}
    </div>
  );
}
