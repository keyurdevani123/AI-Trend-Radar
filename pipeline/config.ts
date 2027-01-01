/** Tunable constants for the scheduled pipeline. Owner-facing limits live in `autopilot_settings`. */

export const CATEGORIES = {
  coding: "Coding: code assistants, editors, coding agents and their add-ons, code review",
  "writing-research": "Writing & Research: general assistants, writing, summarising, research help",
  "image-design": "Image & Design: image generation, design, 3D models",
  "audio-voice": "Audio & Voice: speech, transcription, music",
  video: "Video: making, remaking, editing, or captioning video",
  automation: "Automation: workflow automation, and control of a browser, phone, or computer",
  "ai-agents": "AI Agents: general-purpose personal agents, and platforms or frameworks for building and coordinating agents",
  "local-ai": "Local AI: run models, or a private chat screen for them, on your own machine",
  "knowledge-search": "Knowledge & Search: chat with documents, RAG, knowledge bases, web data for AI",
  "ai-infrastructure": "AI Infrastructure: SDKs, gateways, training, evaluation, observability, serving",
  "data-analytics": "Data & Analytics: text-to-SQL, extraction, dashboards, business or finance analysis",
} as const;

export type CategorySlug = keyof typeof CATEGORIES;
export const CATEGORY_SLUGS = Object.keys(CATEGORIES) as CategorySlug[];

export const SEARCH_TOPICS = [
  "ai-tools",
  "generative-ai",
  "llm",
  "ai-agents",
  "ai-assistant",
  "rag",
  "text-to-speech",
  "text-to-image",
];

/**
 * Groq's free plan allows each of these models 10 requests and 8,000 tokens a minute, and 100 requests and
 * 200,000 tokens a day. Source: console.groq.com/docs/rate-limits, checked 2027-01-01.
 */
export const AI = {
  url: "https://api.groq.com/openai/v1/chat/completions",
  model: "openai/gpt-oss-120b",
  fallbackModel: "openai/gpt-oss-20b",
  intervalMs: 6500,
  /** Source, instructions, schema, and output together must stay below 8,000 tokens. */
  maxSourceTokens: 2200,
  maxOutputTokens: 2000,
  schemaTokens: 400,
  /** How long a model rests after an outage before it is tried again. */
  cooldownMs: 2 * 60_000,
} as const;

export const LIMITS = {
  searchPageSize: 50,
  /** Established repositories are read one page deeper on each run, then the cycle restarts. */
  searchPages: 6,
  freshWindowDays: 90,
  inactiveAfterDays: 180,
  aiCallsPerRun: 40,
  /** Leaves time for the other stages before GitHub's 30-minute job limit. */
  aiMinutesPerRun: 18,
  submissionsPerRun: 20,
  /** Older AI text is rewritten a few entries at a time, so new tools keep most of the AI budget. */
  rewritesPerRun: 10,
  rewriteAfterDays: 120,
  /** A candidate the AI could not process is held for the owner after this many tries. */
  maxAttempts: 3,
  retryAfterDays: 14,
  heldExpiresAfterDays: 30,
  candidateHistoryDays: 14,
  metricHistoryDays: 90,
  unseenCandidateDays: 45,
} as const;

/** Licences that allow free use. Anything else shows pricing as unverified instead of guessing. */
export const FREE_LICENSES = new Set([
  "MIT", "Apache-2.0", "BSD-2-Clause", "BSD-3-Clause", "ISC", "MPL-2.0", "Unlicense", "0BSD",
  "GPL-2.0", "GPL-3.0", "LGPL-2.1", "LGPL-3.0", "AGPL-3.0", "EPL-2.0", "BSL-1.0", "CC0-1.0",
]);

export function openSourceLicense(spdx: string | null): string | null {
  const id = spdx?.replace(/-(only|or-later)$/, "") ?? "";
  return FREE_LICENSES.has(id) ? id : null;
}

export const DAY_MS = 24 * 60 * 60 * 1000;

export type Settings = {
  enabled: boolean;
  max_publish_per_run: number;
  min_stars: number;
  min_confidence: number;
};
