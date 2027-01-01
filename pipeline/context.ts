import type { Settings } from "./config.ts";
import type { Database } from "./database.ts";
import type { GitHub } from "./github.ts";
import type { Fetch } from "./http.ts";
import type { Writer } from "./ai.ts";
import type { Resolve } from "./website.ts";

export type Stats = Record<
  "discovered" | "evaluated" | "published" | "held" | "rejected" | "duplicates" | "waitingForAi" |
  "submissions" | "metrics" | "retired" | "upgraded" | "aiCalls",
  number
>;

export type Context = {
  database: Database;
  github: GitHub;
  writer: Writer;
  fetchImpl: Fetch;
  resolve?: Resolve;
  settings: Settings;
  now: Date;
  stats: Stats;
  /** Problems that did not stop the run but the owner should know about. */
  errors: string[];
  log(message: string): void;
};

export const emptyStats = (): Stats => ({
  discovered: 0, evaluated: 0, published: 0, held: 0, rejected: 0, duplicates: 0, waitingForAi: 0,
  submissions: 0, metrics: 0, retired: 0, upgraded: 0, aiCalls: 0,
});

export const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error)).slice(0, 400);
