/** Tunable constants for the scheduled pipeline. Owner-facing limits live in `autopilot_settings`. */

export const CATEGORIES = {
  coding: "Coding: code assistants, editors, coding agents, code review",
  "writing-research": "Writing & Research: general assistants, writing, summarising, research help",
  "image-design": "Image & Design: image generation, design, 3D",
  "audio-voice": "Audio & Voice: speech, transcription, music",
  video: "Video: video generation, editing, captioning",
  automation: "Automation: workflow automation, browser and app control",
  "ai-agents": "AI Agents: agent apps, agent builders, multi-agent frameworks, memory for agents",
  "local-ai": "Local AI: run models or a private chat interface on your own machine",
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

export const LIMITS = {
  searchPageSize: 50,
  /** Established repositories are read one page deeper on each run, then the cycle restarts. */
  searchPages: 6,
  freshWindowDays: 90,
  inactiveAfterDays: 180,
  aiCallsPerRun: 40,
  submissionsPerRun: 20,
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

export const DAY_MS = 24 * 60 * 60 * 1000;

export type Settings = {
  enabled: boolean;
  max_publish_per_run: number;
  min_stars: number;
  min_confidence: number;
};
