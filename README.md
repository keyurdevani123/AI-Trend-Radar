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

- **Catalog and discovery:** `/`, `/explore`, and `/tools/[slug]` read published tools from Supabase. Search, category, verified-pricing, sort, and page filters share one directory catalog. Development without database credentials shows an explicitly labeled preview; production without credentials shows a configuration error, not sample listings.
- **Evidence and pricing:** tools, categories, source links, price facts, and time-series metrics are stored separately. Pricing appears only while a source-backed verification fact is current; unverified or expired price data stays visibly unverified.
- **Trend tracking:** `/track` distinguishes tools newly added to the directory from Popular and Rising signals. Rankings stay source/category scoped and require fresh comparable snapshots; no cross-source score is produced.
- **Searchable tool pages:** `/tools/[slug]` includes audiences, use cases, limitations, official links, canonical metadata, and SoftwareApplication structured data.
- **Suggestion intake:** `/suggest` accepts ideas for human review; `/api/submissions` validates input and writes only pending entries.
- **Admin workspace:** `/admin` provides a single-token owner dashboard for catalog drafts, source verification, dated pricing facts, submission review, GitHub candidate review, and data health. Publishing requires a checked official source; reviewing a lead never publishes it.
- **Automated discovery:** `.github/workflows/collect-candidates.yml` runs twice daily and on manual dispatch. One script collects GitHub repository candidates for review; another records metrics only for verified GitHub/Hacker News sources linked to published tools. Both candidate and published metric history are separate and retained for 90 days.
- **Source policy:** see [`docs/data-sources.md`](./docs/data-sources.md) for the recommended primary sources, API constraints, and what each signal can/cannot support.
- **Editorial controls:** see [`docs/curation.md`](./docs/curation.md) for the manual verification/publishing steps and safe source-linking SQL.
- **SEO and presentation:** responsive styles, semantic HTML, sitemap, robots rules, and page-specific metadata.

## Supabase setup (live catalog and submissions)

The local development preview works without external credentials. Production needs Supabase configured to display live listings. To persist suggestions and use `/admin`:

1. Create a Supabase project. Run [`supabase/schema.sql`](./supabase/schema.sql), then run [`supabase/migrations/20261230220000_public_catalog.sql`](./supabase/migrations/20261230220000_public_catalog.sql) in its SQL editor. The migration is additive and leaves your existing 141 GitHub candidates intact.
2. Copy `.env.example` to `.env.local`.
3. Set `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` from the Supabase project settings. The service-role key is server-only; never use a `NEXT_PUBLIC_` prefix for it.
4. Set `ADMIN_API_TOKEN` to a unique, long random secret and restart the app. Locally, open `http://localhost:3000/admin`; in production, set the same server-only variable in your web host, redeploy, and open `<your-site>/admin`. Enter only this admin token in the page—not a Supabase key. It is held in page memory and cleared when you lock the workspace or reload.
5. Run `npm run seed:catalog` to idempotently add the 10 starter listings as **drafts**, categories, and official links. The script reads `.env.local`. A curator must verify each listing and explicitly publish it in Supabase (`status = 'published'`, with `editorial_checked_at` set) before it appears publicly. Seeded source verification and pricing facts remain unset. Only add pricing facts after verifying an `official` source link; the pricing record reuses that source row rather than duplicating its URL.
6. Set `NEXT_PUBLIC_SITE_URL` to the canonical production origin before deployment so generated SEO URLs are correct.
7. Add `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` as GitHub repository Actions secrets. Set the same server-only variables in the web host (for example, Vercel) to enable the live catalog. GitHub Actions supplies `GITHUB_TOKEN`; no personal GitHub token is needed.
8. To populate trend history, a curator must first add and verify an exact GitHub repository (`source_type='github'`, `external_id='owner/repo'`) or Hacker News story (`source_type='hacker_news'`, `external_id='<story id>'`) for a published tool. Scheduled runs then collect those metrics. Candidate rows are not automatically linked to public tools.

Suggestion intake is limited to five submissions per IP per UTC day. The database stores only a keyed hash for that rate limit and removes entries older than 30 days. The app expects the hosting proxy to provide `x-real-ip` or `x-forwarded-for`; production requests without a client address fail closed.

## Current data and boundaries

As of 2026-12-30, nine starter profiles have been checked against official product or documentation pages and published; Perplexity remains a draft because its official pages could not be reviewed here. Pricing facts and published-tool metric snapshots are still empty, so the UI correctly shows those as unverified or unavailable. GitHub candidate repositories remain separate and are never published automatically. Popular and Rising results require linked, verified sources and enough comparable history; candidate snapshots do not count as product metrics. Product Hunt ingestion is deferred pending commercial-use permission. AI summaries, analytics, and bot-challenge integration are not connected. No source metrics are fabricated.

## Credentials / API keys

- **No AI/provider API key** is needed. Local development uses a clearly labeled preview; the live catalog, saved submissions, and admin data require server-side Supabase URL + service-role key.
- **`ADMIN_API_TOKEN`** is needed for the private admin workspace at `/admin`; it is separate from all Supabase keys.
- GitHub Actions provides a scoped `GITHUB_TOKEN` for repository candidate search; no additional key is needed for this collector.
- Hacker News collection needs no API key. Product Hunt and OpenRouter integrations are deferred pending access/terms review; no model API key is used by this build.
