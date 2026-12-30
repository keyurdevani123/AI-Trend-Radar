"use client";

import { useCallback, useEffect, useState } from "react";

type Candidate = {
  id: string;
  repository_url: string;
  full_name: string;
  description: string | null;
  homepage_url: string | null;
  language: string | null;
  topics: string[];
  stars: number;
  forks: number;
  open_issues: number;
  github_pushed_at: string | null;
  last_seen_at: string;
};

export function GithubCandidateInbox({ token, onChanged }: { token: string; onChanged: () => void }) {
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  const loadCandidates = useCallback(async () => {
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/admin/candidates", {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Could not load candidates.");
      setCandidates(result);
      setMessage(`${result.length} pending ${result.length === 1 ? "candidate" : "candidates"}.`);
    } catch (error) {
      setCandidates([]);
      setMessage(error instanceof Error ? error.message : "Could not load candidates.");
    } finally {
      setBusy(false);
    }
  }, [token]);

  useEffect(() => {
    void loadCandidates();
  }, [loadCandidates]);

  async function reviewCandidate(id: string, status: "reviewed" | "rejected") {
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/admin/candidates", {
        method: "PATCH",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ id, status }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Could not update candidate.");
      setCandidates((current) => current.filter((candidate) => candidate.id !== id));
      setMessage(status === "reviewed" ? "Marked reviewed. Add it to the public catalog only after editorial verification." : "Candidate rejected.");
      onChanged();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not update candidate.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="candidate-inbox" aria-labelledby="candidate-inbox-title">
      <h2 id="candidate-inbox-title">GitHub-discovered candidates</h2>
      <p>Scheduled repository searches suggest leads only. Stars and repository descriptions are not proof that a project is a usable AI product.</p>
      <div className="admin-queue-toolbar">
        <p>Review candidates separately; this never creates or publishes a tool.</p>
        <button className="button button-secondary" disabled={busy} onClick={() => void loadCandidates()} type="button">
          {busy ? "Loading…" : "Refresh candidates"}
        </button>
      </div>
      <p className="admin-message" role="status">{message}</p>
      {candidates.length > 0 && (
        <div className="admin-list">
          {candidates.map((candidate) => (
            <article className="admin-card" key={candidate.id}>
              <div className="admin-card-heading">
                <h3>{candidate.full_name}</h3>
                <span className="candidate-stars">{candidate.stars.toLocaleString()} GitHub stars</span>
              </div>
              <a href={candidate.repository_url} target="_blank" rel="noopener noreferrer">Repository ↗</a>
              {candidate.homepage_url && (
                <p><a href={candidate.homepage_url} target="_blank" rel="noopener noreferrer">Project homepage ↗</a></p>
              )}
              <p>{candidate.description || "No repository description."}</p>
              <p className="candidate-meta">
                {candidate.language || "Language not set"} · {candidate.forks.toLocaleString()} forks · {candidate.open_issues.toLocaleString()} open issues
              </p>
              {candidate.topics.length > 0 && <p className="candidate-meta">Topics: {candidate.topics.join(", ")}</p>}
              <div className="admin-actions">
                <button className="button button-primary" disabled={busy} onClick={() => void reviewCandidate(candidate.id, "reviewed")}>Mark reviewed</button>
                <button className="button button-secondary" disabled={busy} onClick={() => void reviewCandidate(candidate.id, "rejected")}>Reject</button>
              </div>
            </article>
          ))}
        </div>
      )}
      <p className="admin-disclaimer">Reviewing a repository does not publish it. Confirm the canonical product, official links, use cases, and licensing before adding it to the public directory.</p>
    </section>
  );
}
