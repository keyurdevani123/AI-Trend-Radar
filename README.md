# AI Trend Radar

A lightweight Next.js directory for discovering AI tools by task. Public tool pages are statically generated with source links, practical use cases, limitations, and SEO metadata. Popularity labels are intentionally withheld until dated, comparable trend snapshots exist.

## Run locally

```powershell
npm install
npm run dev
```

Open `http://localhost:3000`. To run checks:

```powershell
npm test
npm run typecheck
npm run build
```

## Modules

- **Catalog and discovery:** `lib/catalog.ts`, `/`, and `/explore` provide 10 curated starting points, task-oriented search, category filters, and a visible seed update date.
- **Trend tracking:** `/track` distinguishes tools newly added to the directory from Popular and Rising signals. Rankings stay unavailable until comparable historical snapshots exist; `lib/trends.ts` keeps source/category cohorts separate, log-normalizes outliers, and flags incomplete histories.
- **Searchable tool pages:** `/tools/[slug]` includes audiences, use cases, limitations, official links, canonical metadata, and SoftwareApplication structured data.
- **Suggestion intake:** `/suggest` accepts ideas for human review; `/api/submissions` validates input and writes only pending entries.
- **Review queue:** `/admin` loads pending suggestions and GitHub-discovered candidates using a server-verified bearer token. Reviewing a candidate does not publish it; editorial verification is still required.
- **Automated discovery:** `.github/workflows/collect-candidates.yml` runs twice daily and on manual dispatch. The dependency-free Node script searches GitHub repositories, upserts candidate metadata, records star/fork/issue snapshots, and retains 90 days of history for later source-specific trend analysis.
- **SEO and presentation:** responsive styles, semantic HTML, sitemap, robots rules, and page-specific metadata.

## Optional Supabase setup

The directory and tool pages work without external credentials. To persist suggestions and use `/admin`:

1. Create a Supabase project and run [`supabase/schema.sql`](./supabase/schema.sql) in its SQL editor.
2. Copy `.env.example` to `.env.local`.
3. Set `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` from the Supabase project settings. The service-role key is server-only; never use a `NEXT_PUBLIC_` prefix for it.
4. Set `ADMIN_API_TOKEN` to a unique, long random secret and restart the app. Enter it in `/admin`; it is held in page memory only.
5. Set `NEXT_PUBLIC_SITE_URL` to the canonical production origin before deployment so generated SEO URLs are correct.
6. To enable scheduled GitHub candidate discovery, add `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` as GitHub repository Actions secrets. `GITHUB_TOKEN` is supplied by Actions automatically; no personal GitHub token is required. Run the workflow manually once to confirm credentials and database setup.

Suggestion intake is limited to five submissions per IP per UTC day. The database stores only a keyed hash for that rate limit and removes entries older than 30 days. The app expects the hosting proxy to provide `x-real-ip` or `x-forwarded-for`; production requests without a client address fail closed.

## Current data and boundaries

The included tools are editorial seed entries, not independently verified endorsements. Listings link to official provider pages; pricing and current features are explicitly left for users to verify. The GitHub workflow collects repository candidates, not verified products, and keeps them private for review. Popular and Rising results remain unavailable until curated products have enough comparable source history; repository snapshots are currently a candidate-research signal only. Hacker News ingestion, public ranking integration, tool editing/merging/deactivation, AI summaries, analytics, and bot-challenge integration are not connected yet. No source metrics are fabricated.

## Credentials / API keys

- **No API key** is required to run the public directory.
- **Supabase URL + service-role key + `ADMIN_API_TOKEN`** are needed only for saved submissions and the admin review queue.
- GitHub Actions provides a scoped `GITHUB_TOKEN` for repository candidate search; no additional key is needed for this collector.
- A Gemini/Groq key is optional for future cached summaries and is not used by this build.
