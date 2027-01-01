"use client";

import { useCallback, useEffect, useState } from "react";

type Draft = {
  name: string;
  one_liner: string;
  description: string;
  audience: string;
  use_cases: string[];
  limitations: string;
  category_slug: string;
  canonical_url: string;
};
type Item = {
  kind: "candidate" | "submission";
  id: string;
  title: string;
  url: string;
  note: string | null;
  email: string | null;
  stars: number | null;
  draft: Draft | null;
  reasons: string[];
};

const REASONS: Record<string, string> = {
  low_confidence: "The AI was not sure about this one",
  sensitive_use: "Security or cloning tool that could be misused",
  unusual_star_pattern: "Star count looks unusual",
  below_star_minimum: "Suggested by a visitor, but has few stars",
  ai_text_not_grounded: "AI text did not match the source, so only basic facts are filled in",
  about_existing_tool: "A visitor wrote about a tool you already list",
  website_unreadable: "The website blocks automatic reading",
  no_ai_key: "Add an AI key to get a ready draft",
  ready_to_publish: "Suggested by a visitor, draft is ready",
  terms_violation: "May break another service’s terms",
  impersonation: "May imitate another brand",
  medical_or_legal_claims: "Makes medical or legal claims",
};

const text = (value: unknown) => (typeof value === "string" && value ? value : null);
type Row = Record<string, unknown>;
const toItem = (kind: Item["kind"]) => (row: Row): Item => ({
  kind,
  id: String(row.id),
  title: String(row.full_name ?? row.name),
  url: String(row.repository_url ?? row.url),
  note: text(row.reason ?? row.description),
  email: text(row.submitter_email),
  stars: typeof row.stars === "number" ? row.stars : null,
  draft: (row.draft as Draft | null) ?? null,
  reasons: (row.decision_reasons as string[] | null) ?? [],
});

export function AdminReview({ token, onChanged }: { token: string; onChanged: () => void }) {
  const [items, setItems] = useState<Item[] | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/admin/review", { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      setItems([...result.submissions.map(toItem("submission")), ...result.candidates.map(toItem("candidate"))]);
    } catch (error) {
      setItems([]);
      setMessage(error instanceof Error ? error.message : "Could not load the list.");
    }
  }, [token]);
  useEffect(() => { void load(); }, [load]);

  async function decide(targets: Item[], action: "publish" | "dismiss") {
    setBusy(true);
    setMessage("");
    const done = new Set<string>();
    let problem = "";
    for (const item of targets) {
      const response = await fetch("/api/admin/review", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ kind: item.kind, id: item.id, action }),
      }).catch(() => null);
      if (response?.ok) done.add(item.id);
      else problem = (await response?.json().catch(() => null))?.error ?? "The connection failed. Try again.";
    }
    setBusy(false);
    setMessage(problem || (action === "publish" ? `${targets[0].draft?.name ?? "Listing"} is live.` : `${done.size} dismissed.`));
    if (problem) await load();
    else setItems((current) => current?.filter((item) => !done.has(item.id)) ?? null);
    onChanged();
  }

  if (!items) return <p className="admin-message" role="status">Loading…</p>;
  return (
    <section aria-labelledby="review-title">
      <div className="admin-section-head">
        <div>
          <h2 id="review-title">{items.length ? `${items.length} waiting for your choice` : "Nothing needs you"}</h2>
          <p>{items.length
            ? "All optional. Anything you skip closes by itself after 30 days."
            : "Autopilot handles clear cases. Unsure ones and visitor suggestions show up here."}</p>
        </div>
        {items.length > 1 && (
          <button type="button" className="button button-secondary" disabled={busy}
            onClick={() => { if (window.confirm(`Dismiss all ${items.length} items?`)) void decide(items, "dismiss"); }}>
            Dismiss all
          </button>
        )}
      </div>
      <p className="admin-message" role="status">{message}</p>
      <div className="admin-list">
        {items.map((item) => (
          <article className="admin-card" key={item.id}>
            <div className="admin-card-heading">
              <h3>{item.draft?.name ?? item.title}</h3>
              {item.stars !== null && <span className="candidate-stars">★ {item.stars.toLocaleString()}</span>}
            </div>
            <ul className="reason-list">{item.reasons.map((reason) => <li key={reason}>{REASONS[reason] ?? reason.replaceAll("_", " ")}</li>)}</ul>
            <p>{item.draft?.one_liner ?? item.note}</p>
            <a href={item.url} target="_blank" rel="noopener noreferrer">{item.url} ↗</a>
            {item.kind === "submission" && item.draft && item.note && <p>Visitor’s note: {item.note}</p>}
            {item.email && <p className="admin-email">Reply to: {item.email}</p>}
            {item.draft && (
              <details>
                <summary>Read the full draft</summary>
                <p>{item.draft.description}</p>
                <p><strong>Best for:</strong> {item.draft.audience}</p>
                {item.draft.use_cases.length > 0 && <p><strong>Use it to:</strong> {item.draft.use_cases.join("; ")}</p>}
                <p><strong>Limitations:</strong> {item.draft.limitations}</p>
                <p><strong>Category:</strong> {item.draft.category_slug} · <strong>Link:</strong> {item.draft.canonical_url}</p>
              </details>
            )}
            <div className="admin-actions">
              {item.draft && <button type="button" className="button button-primary" disabled={busy} onClick={() => void decide([item], "publish")}>Publish</button>}
              <button type="button" className="button button-secondary" disabled={busy} onClick={() => void decide([item], "dismiss")}>
                {item.draft ? "Dismiss" : "Done"}
              </button>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
