# Autopilot rules

Everything here runs in `pipeline/`. Limits marked *setting* can be changed in `/admin`; the others are in `pipeline/config.ts`.

## 1. Rules before any AI call (`pipeline/rules.ts`)

- **Rejected:** forks, archived, no update in 180 days, no description, mostly non-English description, lists, courses, books, prompt collections, adult or leaked content.
- **Waits 14 days:** fewer than 300 stars (*setting*). A "Show HN" launch needs a third of that.
- **Held for you:** security-testing or cloning tools, more than 2,000 stars with almost no forks, or more than 5,000 stars within 14 days of creation.

## 2. AI profile (`pipeline/ai.ts`, `pipeline/profile.ts`)

The AI receives the repository details and the start of its README, marked as untrusted text. Its answer must fit a fixed schema. It is refused, and corrected once, unless:

- at least two evidence quotes appear word for word in the source;
- every number in the text appears in the source;
- the tool name appears in the source;
- there are no links, markup, or marketing words;
- each field has a sensible length.

The model first writes down the job a person gets done, then picks the category for that job. If it still answers "AI Agents" for a job that clearly names one subject, such as video or SQL, that subject decides.

After three failed runs, the candidate is held with a basic draft.

## 3. Decision (`pipeline/review.ts`)

| AI result | Outcome |
| --- | --- |
| Not a usable AI tool | Rejected |
| Adult, abusive, or scam content | Rejected |
| Other risk flag, or confidence under 0.80 | Held for you |
| Otherwise | Published, at most 12 per run (*setting*) |

Confidence is the model's own estimate. It is only one of several checks because models can be wrong about themselves. To change it, run `update autopilot_settings set min_confidence = 0.85;` in Supabase.

## 4. After publishing (`pipeline/maintain.ts`)

- Archived repositories are taken down at once; unreachable ones after three checks in a row. Only listings that autopilot created are affected.
- "Free, open source" is renewed while the licence stays the same and ends when it changes.
- Up to 10 automatic listings per run are rewritten (`pipeline/rewrite.ts`) when the AI instructions changed or the text is 120 days old. Listings you approved or edited are never rewritten, and a worse second answer never replaces or removes the current text. After changing the prompt, raise `PROMPT_REVISION` in `pipeline/profile.ts`.
- Every publish and removal is recorded in `admin_audit`, with the evidence quotes.

## Suggestions from visitors

- GitHub links join the normal queue. If the project has few stars, it is held for you instead of waiting.
- Websites get a draft but are never published without you, because anyone can submit one.
- A message about a tool you already list is shown to you as a correction.

## Free-plan budget

| Resource | Use per run |
| --- | --- |
| GitHub search | 16 requests |
| GitHub repository data | 1 request per 40 repositories |
| AI (Groq) | At most 40 requests or 18 minutes, paced to the free 8,000 tokens a minute |
| GitHub Actions | Up to about 25 minutes, 30 at most |

`openai/gpt-oss-120b` does the writing. `openai/gpt-oss-20b` takes over when the main model's daily quota ends, Groq retires it, or it is failing; after an outage the main model is tried again two minutes later. Both must pass the same checks. When neither can answer, candidates wait for the next run.

Free quotas change, so check [your limits](https://console.groq.com/settings/limits). If a model is retired, set the Actions variable `GROQ_MODEL` or `GROQ_FALLBACK_MODEL`; no code change is needed. A replacement must support strict structured outputs.
