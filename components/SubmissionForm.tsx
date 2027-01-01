"use client";

import { FormEvent, useState } from "react";

type SubmitState = { kind: "idle" | "sending" | "success" | "error"; message: string };

export function SubmissionForm({
  initialName = "",
  initialUrl = "",
}: {
  initialName?: string;
  initialUrl?: string;
}) {
  const [state, setState] = useState<SubmitState>({ kind: "idle", message: "" });

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    setState({ kind: "sending", message: "Sending suggestion…" });

    try {
      const response = await fetch("/api/submissions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: values.get("name"),
          url: values.get("url"),
          reason: values.get("reason"),
          email: values.get("email") || null,
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Could not send this suggestion.");
      form.reset();
      setState({ kind: "success", message: "Thanks! We check new suggestions twice a day." });
    } catch (error) {
      setState({
        kind: "error",
        message: error instanceof Error ? error.message : "Something went wrong. Please try again.",
      });
    }
  }

  return (
    <form className="submission-form" onSubmit={handleSubmit}>
      <label>
        Tool name
        <input name="name" required maxLength={100} placeholder="e.g. Example AI" defaultValue={initialName} />
      </label>
      <label>
        Official website
        <input name="url" type="url" required maxLength={500} placeholder="https://…" defaultValue={initialUrl} />
      </label>
      <label>
        What is useful about it, or what should we fix?
        <textarea name="reason" required minLength={10} maxLength={1000} rows={4} placeholder="For example: it turns meeting recordings into notes." />
      </label>
      <label>
        Email for a follow-up <span className="optional">(optional)</span>
        <input name="email" type="email" maxLength={254} placeholder="you@example.com" />
      </label>
      <button className="button button-primary" type="submit" disabled={state.kind === "sending"}>
        {state.kind === "sending" ? "Sending…" : "Send"}
      </button>
      {state.message && (
        <p className={`form-message ${state.kind}`} role={state.kind === "error" ? "alert" : "status"}>
          {state.message}
        </p>
      )}
      <p className="form-privacy">
        Your email is only used if we have a question about this suggestion.
      </p>
    </form>
  );
}
