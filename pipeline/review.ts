import { DAY_MS, LIMITS } from "./config.ts";
import type { Context } from "./context.ts";
import { candidateRow } from "./discover.ts";
import type { RepositoryState } from "./github.ts";
import { isClearTemplate, profileFromAnswer, repositorySource, templateProfile, type AiAnswer, type Profile } from "./profile.ts";
import { assessRepository, officialWebsite } from "./rules.ts";
import { readWebsite } from "./website.ts";

type Candidate = {
  id: string;
  full_name: string;
  origin: string;
  hn_story_id: string | null;
  stars: number;
  attempts: number;
  github_created_at: string | null;
};

const PUBLISHABLE_TYPES = ["application", "developer_tool", "library"];
const BLOCKING_FLAGS = ["adult_content", "malware_or_abuse", "gambling_or_scam"];

/** Turns the model's judgement into a decision. Reasons are shown to the owner. */
export function judgeAnswer(answer: AiAnswer, minConfidence: number): { verdict: "publish" | "hold" | "reject"; reasons: string[] } {
  if (!answer.is_ai_tool || !PUBLISHABLE_TYPES.includes(answer.listing_type)) return { verdict: "reject", reasons: ["not_an_ai_tool"] };
  if (answer.risk_flags.some((flag) => BLOCKING_FLAGS.includes(flag))) return { verdict: "reject", reasons: answer.risk_flags };
  if (answer.risk_flags.length) return { verdict: "hold", reasons: answer.risk_flags };
  if (answer.confidence < minConfidence) return { verdict: "hold", reasons: ["low_confidence"] };
  return { verdict: "publish", reasons: [] };
}

/** Alternates new projects with established ones so a large backlog cannot starve the "New" section. */
function interleave(candidates: Candidate[], now: Date): Candidate[] {
  const isFresh = (candidate: Candidate) => candidate.github_created_at !== null &&
    now.getTime() - Date.parse(candidate.github_created_at) < LIMITS.freshWindowDays * DAY_MS;
  const fresh = candidates.filter(isFresh);
  const established = candidates.filter((candidate) => !isFresh(candidate));
  const mixed: Candidate[] = [];
  for (let index = 0; index < Math.max(fresh.length, established.length); index += 1) {
    if (fresh[index]) mixed.push(fresh[index]);
    if (established[index]) mixed.push(established[index]);
  }
  return mixed;
}

async function listingUrl(context: Context, repository: RepositoryState): Promise<string> {
  const website = officialWebsite(repository.homepage_url);
  if (!website) return repository.repository_url;
  const page = await readWebsite(website, { fetchImpl: context.fetchImpl, resolve: context.resolve });
  return page.status === "gone" ? repository.repository_url : website;
}

export async function reviewCandidates(context: Context): Promise<void> {
  const { database, github, writer, settings, now, stats } = context;
  const due = await database.select<Candidate>("tool_candidates", {
    select: "id,full_name,origin,hn_story_id,stars,attempts,github_created_at",
    status: "eq.pending",
    evaluate_after: `lte.${now.toISOString()}`,
    order: "stars.desc,id.asc",
  }, 400);
  const queue = interleave(due, now);

  for (let start = 0; start < queue.length; start += 20) {
    if (stats.published >= settings.max_publish_per_run) return;
    const batch = queue.slice(start, start + 20);
    const repositories = await github.repositories(batch.map((candidate) => candidate.full_name));
    for (const candidate of batch) {
      if (stats.published >= settings.max_publish_per_run) return;
      const outcome = await reviewOne(candidate, repositories.get(candidate.full_name.toLowerCase()) ?? null);
      if (outcome === "ai_unavailable") {
        context.log("AI quota is used up for now; remaining candidates wait for the next run.");
        return;
      }
    }
  }

  async function save(candidate: Candidate, values: Record<string, unknown>) {
    await database.update("tool_candidates", { id: `eq.${candidate.id}`, status: "eq.pending" }, {
      evaluated_at: now.toISOString(), ...values,
    });
  }
  async function reject(candidate: Candidate, reasons: string[], confidence: number | null = null) {
    await save(candidate, { status: "rejected", decision_reasons: reasons, confidence, draft: null });
    stats.rejected += 1;
  }
  async function hold(candidate: Candidate, reasons: string[], draft: Profile, confidence: number | null = null) {
    await save(candidate, { status: "held", decision_reasons: reasons, confidence, draft });
    stats.held += 1;
  }

  async function publish(candidate: Candidate, repository: RepositoryState, profile: Profile, confidence: number | null) {
    // Store the refreshed facts first: the database function copies them into the listing.
    await save(candidate, { ...candidateRow(repository), confidence });
    const result = await database.rpc<{ outcome: string; slug?: string }>("publish_listing", {
      p_profile: profile, p_actor: "autopilot", p_candidate_id: candidate.id,
    });
    if (result.outcome === "published") {
      stats.published += 1;
      context.log(`Published ${profile.name}`);
    } else if (result.outcome === "duplicate") stats.duplicates += 1;
  }

  async function reviewOne(candidate: Candidate, repository: RepositoryState | null): Promise<"done" | "ai_unavailable"> {
    stats.evaluated += 1;
    if (!repository) {
      await reject(candidate, ["repository_missing"]);
      return "done";
    }
    const assessment = assessRepository(repository, settings, now, { launchedOnHn: candidate.hn_story_id !== null });
    if (assessment.verdict === "reject") {
      await reject(candidate, assessment.reasons);
      return "done";
    }
    // Someone suggested this one by hand, so a low star count means "ask the owner", not "wait".
    const suggested = candidate.origin === "submission";
    if (assessment.verdict === "defer" && !suggested) {
      await save(candidate, {
        decision_reasons: assessment.reasons,
        evaluate_after: new Date(now.getTime() + LIMITS.retryAfterDays * DAY_MS).toISOString(),
      });
      return "done";
    }
    const mustHold = assessment.verdict !== "pass";

    if (!writer.configured) {
      const preview = templateProfile(repository, repository.repository_url);
      if (!mustHold && !(repository.stars >= 1000 && isClearTemplate(preview))) {
        stats.waitingForAi += 1;
        return "done";
      }
      const profile = { ...preview, canonical_url: await listingUrl(context, repository) };
      if (mustHold) await hold(candidate, assessment.reasons, profile);
      else await publish(candidate, repository, profile, null);
      return "done";
    }

    const source = repositorySource(repository, await github.readme(repository.full_name));
    const result = await writer.describe(source);
    if (result.status === "unavailable") {
      stats.evaluated -= 1;
      return "ai_unavailable";
    }
    if (result.status === "invalid") {
      if (candidate.attempts + 1 < LIMITS.maxAttempts) {
        await save(candidate, { attempts: candidate.attempts + 1, decision_reasons: ["ai_text_not_grounded"] });
      } else {
        await hold(candidate, ["ai_text_not_grounded"], templateProfile(repository, await listingUrl(context, repository)));
      }
      return "done";
    }

    const judgement = judgeAnswer(result.answer, settings.min_confidence);
    const confidence = Math.min(Math.max(result.answer.confidence, 0), 1);
    if (judgement.verdict === "reject") {
      await reject(candidate, judgement.reasons, confidence);
      return "done";
    }
    const profile = profileFromAnswer(result.answer, {
      url: await listingUrl(context, repository),
      license: repository.license_spdx,
      model: result.model,
      fallbackSlug: repository.full_name.split("/")[1],
    });
    const reasons = [...assessment.reasons, ...judgement.reasons];
    if (mustHold || judgement.verdict === "hold") await hold(candidate, reasons, profile, confidence);
    else await publish(candidate, repository, profile, confidence);
    return "done";
  }
}

/** Rewrites entries that were published before an AI key was available. Entries the owner edited are left alone. */
export async function upgradeTemplates(context: Context): Promise<void> {
  const { database, github, writer, settings, stats } = context;
  if (!writer.configured) return;
  const tools = await database.select<{ id: string; canonical_url: string }>("tools", {
    select: "id,canonical_url", status: "eq.published", content_origin: "eq.template",
    editorial_checked_at: "is.null", order: "created_at.asc",
  }, 10);
  if (tools.length === 0) return;
  const sources = await database.select<{ tool_id: string; external_id: string }>("tool_sources", {
    select: "tool_id,external_id", source_type: "eq.github", tool_id: `in.(${tools.map((tool) => tool.id).join(",")})`,
  });
  const categories = await database.select<{ id: string; slug: string }>("categories", { select: "id,slug" });
  const repositories = await github.repositories(sources.map((source) => source.external_id));
  for (const tool of tools) {
    const name = sources.find((source) => source.tool_id === tool.id)?.external_id;
    const repository = name ? repositories.get(name.toLowerCase()) : null;
    if (!repository) continue;
    const result = await writer.describe(repositorySource(repository, await github.readme(repository.full_name)));
    if (result.status === "unavailable") return;
    if (result.status === "invalid") continue;
    const judgement = judgeAnswer(result.answer, settings.min_confidence);
    if (judgement.verdict === "reject") {
      await database.rpc("unpublish_listing", {
        p_tool_id: tool.id, p_reason: "AI review found this is not a usable AI tool.", p_actor: "autopilot",
      });
      stats.retired += 1;
      continue;
    }
    if (judgement.verdict === "hold") continue;
    const profile = profileFromAnswer(result.answer, {
      url: tool.canonical_url, license: repository.license_spdx, model: result.model, fallbackSlug: "tool",
    });
    await database.update("tools", { id: `eq.${tool.id}`, editorial_checked_at: "is.null" }, {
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
  }
}
