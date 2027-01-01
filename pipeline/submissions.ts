import { LIMITS } from "./config.ts";
import type { Context } from "./context.ts";
import { candidateRow } from "./discover.ts";
import { repositoryNameFromUrl } from "./github.ts";
import { profileFromAnswer } from "./profile.ts";
import { judgeAnswer } from "./review.ts";
import { readWebsite } from "./website.ts";

type Submission = { id: string; name: string; url: string; attempts: number };

const urlKey = (value: string) => value.toLowerCase().replace(/^https?:\/\/(www\.)?/, "").replace(/[/?#]+$/, "");

/**
 * Suggestions are prepared, never auto-published from a website: anyone can submit one, and a website
 * has no independent popularity signal. GitHub links join the normal candidate queue instead.
 */
export async function prepareSubmissions(context: Context): Promise<void> {
  const { database, github, writer, settings, now, stats } = context;
  const pending = await database.select<Submission>("submissions", {
    select: "id,name,url,attempts", status: "eq.pending", order: "submitted_at.asc",
  }, LIMITS.submissionsPerRun);
  if (pending.length === 0) return;
  const tools = await database.select<{ id: string; canonical_url: string }>("tools", { select: "id,canonical_url", order: "id.asc" }, 10_000);
  const repositorySources = await database.select<{ tool_id: string; external_id: string }>("tool_sources", {
    select: "tool_id,external_id", source_type: "eq.github", order: "id.asc",
  }, 10_000);

  const save = (submission: Submission, values: Record<string, unknown>) =>
    database.update("submissions", { id: `eq.${submission.id}`, status: "eq.pending" }, {
      evaluated_at: now.toISOString(), ...values,
    });

  for (const submission of pending) {
    const repositoryName = repositoryNameFromUrl(submission.url);
    const existing = tools.find((tool) => urlKey(tool.canonical_url) === urlKey(submission.url))?.id ??
      (repositoryName
        ? repositorySources.find((source) => source.external_id?.toLowerCase() === repositoryName.toLowerCase())?.tool_id
        : undefined);
    stats.submissions += 1;

    if (existing) {
      // The "Suggest a correction" link on tool pages lands here.
      await save(submission, { status: "held", tool_id: existing, decision_reasons: ["about_existing_tool"] });
      stats.held += 1;
      continue;
    }

    if (repositoryName) {
      const repository = (await github.repositories([repositoryName])).get(repositoryName.toLowerCase());
      if (!repository) {
        await save(submission, { status: "rejected", decision_reasons: ["repository_missing"] });
        continue;
      }
      await database.upsert("tool_candidates", "repository_url", [{
        ...candidateRow(repository), origin: "submission", discovery_query: "submission", last_seen_at: now.toISOString(),
      }], "id");
      await save(submission, { status: "approved", decision_reasons: ["queued_for_review"] });
      continue;
    }

    const page = await readWebsite(submission.url, { fetchImpl: context.fetchImpl, resolve: context.resolve });
    if (page.status === "gone") {
      await save(submission, { status: "rejected", decision_reasons: ["website_missing"] });
      stats.rejected += 1;
      continue;
    }
    if (page.status !== "ok" || page.text.length < 200) {
      await save(submission, { status: "held", decision_reasons: ["website_unreadable"] });
      stats.held += 1;
      continue;
    }
    if (!writer.configured) {
      await save(submission, { status: "held", decision_reasons: ["no_ai_key"] });
      stats.held += 1;
      continue;
    }
    const source = `Website title: ${page.title}\nWebsite text:\n${page.text.slice(0, 6000)}`;
    const result = await writer.describe(source);
    if (result.status === "unavailable") return;
    if (result.status === "invalid") {
      const tries = submission.attempts + 1;
      await save(submission, tries < LIMITS.maxAttempts
        ? { attempts: tries }
        : { status: "held", decision_reasons: ["ai_text_not_grounded"] });
      continue;
    }
    const judgement = judgeAnswer(result.answer, settings.min_confidence);
    if (judgement.verdict === "reject") {
      await save(submission, { status: "rejected", decision_reasons: judgement.reasons });
      stats.rejected += 1;
      continue;
    }
    const website = new URL(submission.url.replace(/^http:/i, "https:"));
    website.search = "";
    website.hash = "";
    await save(submission, {
      status: "held",
      decision_reasons: ["ready_to_publish", ...judgement.reasons],
      draft: profileFromAnswer(result.answer, {
        url: website.href, license: null, model: result.model, fallbackSlug: submission.name,
      }),
    });
    stats.held += 1;
  }
}
