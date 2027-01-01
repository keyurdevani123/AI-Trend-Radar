import { DAY_MS, LIMITS } from "./config.ts";
import type { Context } from "./context.ts";
import { profileFromAnswer, PROMPT_REVISION, repositorySource } from "./profile.ts";
import { judgeAnswer } from "./review.ts";

type Entry = { id: string; canonical_url: string; content_origin: string; ai_model: string | null; updated_at: string };

/** True for entries without AI text, written with older instructions, or old enough that the project has moved on. */
export function needsRewrite(entry: Pick<Entry, "content_origin" | "ai_model" | "updated_at">, now: Date): boolean {
  return entry.content_origin === "template" ||
    !entry.ai_model?.endsWith(`#${PROMPT_REVISION}`) ||
    now.getTime() - Date.parse(entry.updated_at) > LIMITS.rewriteAfterDays * DAY_MS;
}

/** Keeps automatic entries current. Entries the owner approved or edited are never touched. */
export async function rewriteEntries(context: Context): Promise<void> {
  const { database, github, writer, settings, now, stats } = context;
  if (!writer.configured) return;
  const entries = (await database.select<Entry>("tools", {
    select: "id,canonical_url,content_origin,ai_model,updated_at",
    status: "eq.published", content_origin: "in.(ai,template)", editorial_checked_at: "is.null", order: "updated_at.asc,id.asc",
  }, 10_000)).filter((entry) => needsRewrite(entry, now)).slice(0, LIMITS.rewritesPerRun);
  if (entries.length === 0) return;

  const sources = await database.select<{ tool_id: string; external_id: string }>("tool_sources", {
    select: "tool_id,external_id", source_type: "eq.github", tool_id: `in.(${entries.map((entry) => entry.id).join(",")})`,
  });
  const categories = await database.select<{ id: string; slug: string }>("categories", { select: "id,slug" });
  const repositories = await github.repositories(sources.map((source) => source.external_id));
  const save = (entry: Entry, values: Record<string, unknown>) =>
    database.update("tools", { id: `eq.${entry.id}`, editorial_checked_at: "is.null" }, values);

  for (const entry of entries) {
    const name = sources.find((source) => source.tool_id === entry.id)?.external_id;
    const repository = name ? repositories.get(name.toLowerCase()) : null;
    if (!repository) continue;
    const result = await writer.describe(repositorySource(repository, await github.readme(repository.full_name)));
    if (result.status === "unavailable") return;
    const verdict = result.status === "ok" ? judgeAnswer(result.answer, settings.min_confidence).verdict : "hold";
    if (result.status === "ok" && verdict === "publish") {
      const profile = profileFromAnswer(result.answer, {
        url: entry.canonical_url, license: repository.license_spdx, model: result.model, fallbackSlug: "tool",
      });
      await save(entry, {
        name: profile.name,
        category_id: categories.find((category) => category.slug === profile.category_slug)?.id,
        one_liner: profile.one_liner,
        description: profile.description,
        audience: profile.audience,
        use_cases: profile.use_cases,
        limitations: profile.limitations,
        content_origin: "ai",
        ai_model: profile.ai_model,
      });
      stats.upgraded += 1;
    } else if (entry.content_origin === "ai") {
      // The text already online passed every check, so it stays. Marking it stops a retry on each run.
      await save(entry, { ai_model: `${entry.ai_model?.replace(/#\d+$/, "")}#${PROMPT_REVISION}` });
    } else if (verdict === "reject") {
      await database.rpc("unpublish_listing", {
        p_tool_id: entry.id, p_reason: "AI review found this is not a usable AI tool.", p_actor: "autopilot",
      });
      stats.retired += 1;
    }
  }
}
