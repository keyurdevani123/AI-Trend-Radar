# AI Trend Radar

A searchable directory of AI tools that finds, checks, and publishes listings by itself, twice a day, on free plans.

## How it works

```
GitHub Actions (every 12 hours)
  1. Metrics      record stars for every published tool, retire dead repositories
  2. Discovery    GitHub topics + "Show HN" launches on Hacker News
  3. Suggestions  read the websites visitors sent and prepare a draft
  4. Review       rules -> AI writes the profile -> grounding checks -> publish, hold, or reject
  5. Upgrades     rewrite basic entries once an AI key is available
  6. Housekeeping delete old history, close unanswered questions
        |
Supabase Postgres  ->  Next.js on your web host (cached pages)
```

What happens to a candidate:

| Result | When | Your work |
| --- | --- | --- |
| Published | Passes the rules, and the AI text is backed by exact quotes from the project's page | None |
| Rejected | Lists, courses, inactive, unsafe, or not an AI tool | None |
| Needs you | AI unsure, sensitive use, odd star pattern, or a website a visitor suggested | One click, or ignore it for 30 days |

The full rules are in [docs/autopilot.md](docs/autopilot.md).

## Set up

1. **Database.** In the Supabase SQL editor, run these files in order. All are safe to re-run.
   1. `supabase/schema.sql`
   2. `supabase/migrations/20261230220000_public_catalog.sql`
   3. `supabase/migrations/20261231090000_autopilot.sql`
2. **AI key (free).** Create one at [Google AI Studio](https://aistudio.google.com/apikey) or [Groq](https://console.groq.com/keys). With both, the second is the backup. Without any, only well-known projects with a clear description are published, with basic text; the rest wait for a key.
3. **GitHub Actions secrets** (repository Settings > Secrets and variables > Actions): `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, and `GEMINI_API_KEY` and/or `GROQ_API_KEY`. `GITHUB_TOKEN` is provided automatically.
4. **Web host variables:** `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `ADMIN_API_TOKEN` (long and random), `NEXT_PUBLIC_SITE_URL`, and optionally `NEXT_PUBLIC_CONTACT_EMAIL`.
5. **First run:** GitHub > Actions > Autopilot > Run workflow.

A new, empty project can add the ten starter tools as drafts with `npm run seed:catalog`. Do not re-run it later: it overwrites edits to those ten.

## Run locally

Requires Node 22.18 or newer.

```powershell
npm install
npm run dev                # http://localhost:3000
npm test                   # includes the real SQL in an embedded Postgres
npm run typecheck
npm run build
npm run autopilot:dry-run  # reads real data, only prints what it would change
```

Copy `.env.example` to `.env.local` first. Without Supabase values, `npm run dev` shows a labelled preview catalog.

## Admin

`/admin` has three tabs:

- **Autopilot:** pause or resume, see recent runs, remove a listing (it will not come back), change limits.
- **Needs you:** optional decisions with the draft already written.
- **Listings:** edit any profile, its sources, or its pricing by hand.

If a run has a problem, GitHub emails you, because the workflow is marked as failed.

## Structure

| Path | Purpose |
| --- | --- |
| `pipeline/` | The scheduled job. No npm dependencies. |
| `scripts/autopilot.ts` | Its command-line entry |
| `app/`, `components/` | Website and admin |
| `lib/` | Search, ranking, formatting, and database reads |
| `supabase/` | SQL schema and migrations |
| `tests/` | Unit tests, plus pipeline tests against real SQL |

## Known limits

- Popular and Rising use GitHub stars, so tools without a public repository (ChatGPT, Midjourney) appear only in New, search, and categories.
- Rising needs about a week of history for each tool.
- Prices of commercial products are entered by hand under Listings. Only open-source licences are detected automatically.
- Automatic checks catch invented quotes, numbers, and links. They cannot prove that every sentence is right, so pages say when no person has reviewed them.
- On free Gemini, submitted text may be used to improve Google's products. Only public project pages are sent, never visitor emails or notes.
- GitHub pauses scheduled workflows in public repositories after 60 days without repository activity. Any commit, or the Enable button in the Actions tab, restarts them.
