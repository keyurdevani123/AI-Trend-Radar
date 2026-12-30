"use client";

import { useCallback, useEffect, useState } from "react";

type Submission = {
  id: string;
  name: string;
  url: string;
  reason: string;
  submitter_email: string | null;
  submitted_at: string;
};

export function AdminInbox({ token, onChanged }: { token: string; onChanged: () => void }) {
  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  const loadQueue = useCallback(async () => {
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/admin/submissions", {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Could not load the queue.");
      setSubmissions(result);
      setMessage(`${result.length} pending ${result.length === 1 ? "suggestion" : "suggestions"}.`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not load the queue.");
      setSubmissions([]);
    } finally {
      setBusy(false);
    }
  }, [token]);

  useEffect(() => {
    void loadQueue();
  }, [loadQueue]);

  async function review(id: string, status: "approved" | "rejected") {
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/admin/submissions", {
        method: "PATCH",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ id, status }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Could not update this suggestion.");
      setSubmissions((current) => current.filter((submission) => submission.id !== id));
      setMessage(status === "approved" ? "Marked reviewed and approved for editorial consideration." : "Suggestion rejected.");
      onChanged();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not update this suggestion.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="admin-content">
      <div className="admin-queue-toolbar">
        <p>Suggestions are private until reviewed. Approval does not publish a tool.</p>
        <button className="button button-secondary" disabled={busy} onClick={() => void loadQueue()} type="button">
          {busy ? "Loading…" : "Refresh suggestions"}
        </button>
      </div>
      <p className="admin-message" role="status">{message}</p>
      {submissions.length > 0 && (
        <div className="admin-list">
          {submissions.map((submission) => (
            <article className="admin-card" key={submission.id}>
              <div className="admin-card-heading">
                <h2>{submission.name}</h2>
                <time dateTime={submission.submitted_at}>{new Date(submission.submitted_at).toLocaleDateString()}</time>
              </div>
              <a href={submission.url} target="_blank" rel="noopener noreferrer">{submission.url} <span aria-hidden="true">↗</span></a>
              <p>{submission.reason}</p>
              {submission.submitter_email && <p className="admin-email">Follow-up: {submission.submitter_email}</p>}
              <div className="admin-actions">
                <button className="button button-primary" disabled={busy} onClick={() => void review(submission.id, "approved")}>Approve for editorial consideration</button>
                <button className="button button-secondary" disabled={busy} onClick={() => void review(submission.id, "rejected")}>Reject</button>
              </div>
            </article>
          ))}
        </div>
      )}
      <p className="admin-disclaimer">Approval keeps a suggestion in the review workflow; it does not automatically publish a listing or imply vendor verification.</p>
    </div>
  );
}
