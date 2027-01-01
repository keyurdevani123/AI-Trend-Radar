"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";

export type Settings = { enabled: boolean; max_publish_per_run: number; min_stars: number };
type Run = {
  id: string;
  started_at: string;
  status: "running" | "succeeded" | "partial" | "failed";
  stats: { published?: number; held?: number; rejected?: number; waitingForAi?: number; aiConfigured?: boolean; warnings?: string[] };
  errors: string[];
};
type Recent = { id: string; slug: string; name: string; one_liner: string; content_origin: string; categories: { name: string } | null };
export type Autopilot = { settings: Settings; waiting: number | null; drafts: number | null; runs: Run[]; recent: Recent[] };

const STATUS = { running: "Running", succeeded: "OK", partial: "Partly done", failed: "Failed" };
const formatTime = (value: string) => new Date(value).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });

export function AdminAutopilot({ token, data, published, onChanged }: {
  token: string;
  data: Autopilot;
  published: number;
  onChanged: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const { settings, runs, recent } = data;
  const lastRun = runs[0];

  async function send(url: string, method: string, body: unknown, success: string) {
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch(url, {
        method, headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify(body),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      await onChanged();
      setMessage(success);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "That did not work. Try again.");
    } finally {
      setBusy(false);
    }
  }
  const saveSettings = (next: Settings, success: string) => send("/api/admin/autopilot", "PATCH", next, success);

  function submitLimits(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    void saveSettings({
      enabled: settings.enabled,
      max_publish_per_run: Number(form.get("max_publish_per_run")),
      min_stars: Number(form.get("min_stars")),
    }, "Limits saved. They apply from the next run.");
  }

  return (
    <div className="autopilot">
      <section className={`autopilot-status${settings.enabled ? "" : " paused"}`} aria-labelledby="autopilot-title">
        <div>
          <h2 id="autopilot-title">Autopilot is {settings.enabled ? "on" : "paused"}</h2>
          <p>
            {published} tools are live{data.waiting !== null && `, ${data.waiting} more are in the queue`}.{" "}
            {lastRun ? `Last run ${formatTime(lastRun.started_at)}.` : "It has not run yet. The first run is on the 12-hour schedule."}
          </p>
        </div>
        <button type="button" className={`button ${settings.enabled ? "button-secondary" : "button-primary"}`} disabled={busy}
          onClick={() => void saveSettings({ ...settings, enabled: !settings.enabled }, settings.enabled ? "Paused. Nothing new will be published." : "Autopilot is on.")}>
          {settings.enabled ? "Pause" : "Turn on"}
        </button>
      </section>
      {lastRun?.stats.aiConfigured === false && (
        <p className="admin-notice">
          <strong>No AI key is connected.</strong> Only well-known projects are published, with basic text, and {lastRun.stats.waitingForAi ?? 0} are
          waiting. Add <code>GEMINI_API_KEY</code> or <code>GROQ_API_KEY</code> to your GitHub Actions secrets.
        </p>
      )}
      <p className="admin-message" role="status">{message}</p>

      <section aria-labelledby="recent-title">
        <div className="admin-section-head">
          <div>
            <h2 id="recent-title">Published automatically</h2>
            <p>A quick glance is enough. Removing one also stops it from coming back.</p>
          </div>
        </div>
        {recent.length > 0 ? (
          <ul className="recent-list">
            {recent.map((tool) => (
              <li key={tool.id}>
                <div>
                  <Link href={`/tools/${tool.slug}`} target="_blank">{tool.name}</Link>
                  <small>{tool.categories?.name}{tool.content_origin === "template" ? " · basic text" : ""}</small>
                  <p>{tool.one_liner}</p>
                </div>
                <button type="button" className="button button-secondary" disabled={busy}
                  onClick={() => void send("/api/admin/review", "POST", { kind: "tool", id: tool.id, action: "unpublish" }, `${tool.name} was removed.`)}>
                  Remove
                </button>
              </li>
            ))}
          </ul>
        ) : <p className="admin-empty-note">Nothing has been published automatically yet.</p>}
      </section>

      <section aria-labelledby="runs-title">
        <h2 id="runs-title">Recent runs</h2>
        {runs.length > 0 ? (
          <div className="track-table-wrap" tabIndex={0} role="region" aria-label="Recent runs">
            <table className="track-table">
              <thead><tr><th scope="col">Started</th><th scope="col">Result</th><th scope="col" className="number">Published</th><th scope="col" className="number">For you</th><th scope="col" className="number">Rejected</th></tr></thead>
              <tbody>
                {runs.map((run) => (
                  <tr key={run.id}>
                    <th scope="row">{formatTime(run.started_at)}</th>
                    <td>{STATUS[run.status]}{[...run.errors, ...(run.stats.warnings ?? [])].slice(0, 3).map((note) => <small key={note}>{note}</small>)}</td>
                    <td className="number">{run.stats.published ?? "—"}</td>
                    <td className="number">{run.stats.held ?? "—"}</td>
                    <td className="number">{run.stats.rejected ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <p className="admin-empty-note">No runs yet.</p>}
      </section>

      <section aria-labelledby="limits-title">
        <h2 id="limits-title">Limits</h2>
        <form className="limits-form" onSubmit={submitLimits} key={`${settings.max_publish_per_run}-${settings.min_stars}`}>
          <label>Most tools to publish per run<input name="max_publish_per_run" type="number" min={0} max={50} required defaultValue={settings.max_publish_per_run} /></label>
          <label>Fewest GitHub stars needed<input name="min_stars" type="number" min={0} max={1000000} required defaultValue={settings.min_stars} /></label>
          <button className="button button-secondary" disabled={busy}>Save limits</button>
        </form>
      </section>
    </div>
  );
}
