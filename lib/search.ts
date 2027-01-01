import type { Tool } from "./catalog.ts";

/** What a result card shows plus a compact keyword list, so the page does not ship every description. */
export type ToolSummary = Pick<Tool, "slug" | "name" | "category" | "oneLiner" | "useCases" | "pricing" | "signals" | "addedAt"> & {
  keywords: string;
};

const STOP_WORDS = new Set(("a an and are as at be best by can do for from get good help i in into is it like make me my need of on or " +
  "our some something that the their them this to tool tools want what which with without you your ai app software using use turn convert create project").split(" "));

/** Words people use for the same job. A match through a synonym counts for less than a direct one. */
const SYNONYMS = [
  ["email", "mail", "write", "writing", "draft", "copy", "essay", "blog", "text"],
  ["image", "picture", "photo", "art", "logo", "design", "graphic", "poster", "illustration"],
  ["video", "film", "clip", "movie", "reel", "subtitle", "caption"],
  ["voice", "speech", "audio", "narration", "transcribe", "transcript", "podcast", "music", "song"],
  ["code", "coding", "program", "developer", "debug", "ide"],
  ["pdf", "document", "file", "paper", "knowledge", "note", "rag"],
  ["research", "study", "learn", "homework", "source", "answer"],
  ["automate", "automation", "workflow", "integrate", "repetitive", "schedule"],
  ["agent", "assistant", "chatbot", "chat", "bot"],
  ["local", "offline", "private", "privacy", "selfhosted", "computer"],
  ["data", "spreadsheet", "excel", "sql", "analytics", "chart", "report", "dashboard"],
  ["scrape", "crawl", "website", "browser", "web"],
  ["presentation", "slide", "deck"],
];

function stem(word: string): string {
  const short = word.replace(/(?:ies)$/, "y").replace(/(?:ing|ers?|ed|es|s)$/, "");
  return short.length >= 3 ? short.replace(/([b-df-hj-np-tv-z])\1$/, "$1").replace(/e$/, "") : word;
}

const words = (value: string) => value.toLowerCase().replace(/self[- ]hosted/g, "selfhosted").match(/[\p{L}\p{N}]+/gu) ?? [];
const terms = (value: string) => [...new Set(words(value).filter((word) => !STOP_WORDS.has(word)).map(stem))];
const GROUPS = SYNONYMS.map((group) => new Set(group.map(stem)));

export function summarize(tool: Tool): ToolSummary {
  const { slug, name, category, oneLiner, useCases, pricing, signals, addedAt } = tool;
  const shown = new Set(terms([name, category, oneLiner, ...useCases].join(" ")));
  const keywords = terms(`${tool.description} ${tool.audience}`).filter((term) => !shown.has(term)).join(" ");
  return { slug, name, category, oneLiner, useCases, pricing, signals, addedAt, keywords };
}

function fieldScore(term: string, fields: { terms: string[]; weight: number }[], allowPrefix = true): number {
  let best = 0;
  for (const field of fields) {
    for (const candidate of field.terms) {
      if (candidate === term) best = Math.max(best, field.weight);
      else if (allowPrefix && term.length >= 3 && candidate.startsWith(term)) best = Math.max(best, field.weight * 0.7);
    }
  }
  return best;
}

/** Ranks tools for a name ("cursor") or a plain-language task ("write emails faster"). */
export function searchTools<T extends ToolSummary>(tools: T[], query: string): T[] {
  // If every word is common ("ai tools"), fall back to the words as typed.
  const wanted = terms(query).length ? terms(query) : [];
  const phrase = query.trim().toLowerCase();
  if (!phrase || wanted.length === 0) return [...tools];
  const needed = Math.ceil(wanted.length / 2);

  const results = tools
    .map((tool) => {
      const fields = [
        { terms: terms(tool.name), weight: 10 },
        { terms: terms(tool.category), weight: 5 },
        { terms: terms(`${tool.oneLiner} ${tool.useCases.join(" ")}`), weight: 4 },
        { terms: tool.keywords.split(" "), weight: 2 },
      ];
      let matched = 0;
      let score = tool.name.toLowerCase() === phrase ? 50 : tool.name.toLowerCase().startsWith(phrase) ? 20 : 0;
      for (const term of wanted) {
        const direct = fieldScore(term, fields);
        const related = direct ? 0 : Math.max(0, ...GROUPS.filter((group) => group.has(term))
          .flatMap((group) => [...group].map((word) => fieldScore(word, fields, false)))) * 0.4;
        if (direct || related) matched += 1;
        score += direct || related;
      }
      return { tool, score: matched >= needed ? score : 0 };
    })
    .filter((result) => result.score > 0)
    .sort((left, right) => right.score - left.score || (right.tool.signals?.stars ?? 0) - (left.tool.signals?.stars ?? 0));
  // A weak echo of the query next to a strong match is noise, not a result.
  return results.filter((result) => result.score >= results[0].score * 0.2).map((result) => result.tool);
}
