"use client";

import { useCallback, useState, type FormEvent } from "react";
import { AdminAutopilot, type Autopilot } from "@/components/AdminAutopilot";
import { AdminCatalog } from "@/components/AdminCatalog";
import { AdminReview } from "@/components/AdminReview";

type View = "autopilot" | "review" | "catalog";
type Overview = { published: number; needsYou: number; autopilot: Autopilot | null };

const VIEWS: { id: View; label: string }[] = [
  { id: "autopilot", label: "Autopilot" },
  { id: "review", label: "Needs you" },
  { id: "catalog", label: "Listings" },
];

export function AdminDashboard() {
  const [token, setToken] = useState("");
  const [overview, setOverview] = useState<Overview | null>(null);
  const [view, setView] = useState<View>("autopilot");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  const refresh = useCallback(async () => {
    try {
      const response = await fetch("/api/admin/overview", { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Could not load the workspace.");
      setOverview(result);
      setMessage("");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not load the workspace.");
    }
  }, [token]);

  async function unlock(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    await refresh();
    setBusy(false);
  }

  if (!overview) {
    return (
      <div className="admin-workspace">
        <section className="admin-access-card" aria-labelledby="admin-access-title">
          <h2 id="admin-access-title">Open your workspace</h2>
          <p>Enter the <code>ADMIN_API_TOKEN</code> from your server settings. It is not your Supabase password.</p>
          <form className="admin-access-form" onSubmit={unlock}>
            <label htmlFor="admin-api-token">Admin token</label>
            <input id="admin-api-token" type="password" autoComplete="current-password" value={token} onChange={(event) => setToken(event.target.value)} required />
            <button className="button button-primary" disabled={busy || !token}>{busy ? "Checking…" : "Open"}</button>
          </form>
          <p className="admin-access-hint">The token is forgotten when you lock or reload this page.</p>
          {message && <p className="admin-message" role="alert">{message}</p>}
        </section>
      </div>
    );
  }

  return (
    <div className="admin-workspace">
      <div className="admin-bar">
        <nav className="admin-nav" aria-label="Admin sections">
          {VIEWS.map((item) => (
            <button key={item.id} type="button" aria-pressed={view === item.id} className={view === item.id ? "active" : ""} onClick={() => setView(item.id)}>
              {item.label}
              {item.id === "review" && overview.needsYou > 0 && <span>{overview.needsYou}</span>}
            </button>
          ))}
        </nav>
        <button className="admin-lock-button" type="button" onClick={() => { setToken(""); setOverview(null); setView("autopilot"); }}>Lock</button>
      </div>
      {message && <p className="admin-message" role="alert">{message}</p>}
      {view !== "catalog" && !overview.autopilot ? (
        <div className="admin-notice">
          <strong>One setup step is left.</strong> Open the Supabase SQL editor and run the file{" "}
          <code>supabase/migrations/20261231090000_autopilot.sql</code>, then reload this page.
        </div>
      ) : (
        <>
          {view === "autopilot" && overview.autopilot && (
            <AdminAutopilot token={token} data={overview.autopilot} published={overview.published} onChanged={refresh} />
          )}
          {view === "review" && <AdminReview token={token} onChanged={() => void refresh()} />}
          {view === "catalog" && <AdminCatalog token={token} onChanged={() => void refresh()} />}
        </>
      )}
    </div>
  );
}
