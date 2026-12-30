# Data source policy

Use the source that is authoritative for the specific claim. A discovery signal is not evidence that a product is safe, useful, popular, or correctly priced.

| Source | Use | What it can support | Limits / implementation |
| --- | --- | --- | --- |
| Official vendor/product/pricing pages | Primary tool facts | Product name, official URL, published use cases, current plan/pricing terms | Human review; record the exact source URL, `checked_at`, and a short validity window. Do not scrape or republish full marketing copy without checking the provider's terms. |
| [GitHub REST repository search](https://docs.github.com/en/rest/search/search#search-repositories) | Candidate discovery | Repository metadata, topics, created/pushed dates, stars, forks | Stars/forks describe a repository, not adoption of the vendor's product. Keep results in `tool_candidates` until a person verifies and links the repo to a published tool. Search has a separate authenticated quota; the scheduled workflow makes only a few queries. |
| [GitHub REST repository endpoint](https://docs.github.com/en/rest/repos/repos#get-a-repository) | Metrics for verified GitHub sources | Dated stars and forks for a manually linked, verified repository | Only collect from `tool_sources` linked to published tools with `verified_at`. Store immutable snapshots and compare GitHub metrics only with the same metric/source/category. |
| [Official Hacker News Firebase API](https://github.com/HackerNews/API) | Story discussion signal | Dated story points and comment counts for a human-linked story | A story's discussion is not product adoption. Never match by title alone or combine HN points with GitHub stars. Public API needs no key; poll gently and handle missing/deleted stories. |
| [Hugging Face Hub API](https://huggingface.co/docs/hub/api) | Open-model discovery (later) | Public model, dataset, and Space metadata; model-specific downloads when available | A Hub model/Space is not necessarily a complete product. Preserve model-card and license links and keep download metrics separate by repo and time window. Public API rate limits still apply. |
| [Product Hunt API v2](https://api.producthunt.com/v2/docs) | Potential launch discovery (later) | Public launch/post metadata | Requires an access token. The API documentation says it must not be used commercially without contacting Product Hunt. Do not enable in a monetized product until written access/usage permission is confirmed. |
| [OpenRouter model catalog](https://openrouter.ai/docs/api/api-reference/models/list-all-models-and-their-properties) | Optional model/API comparison (later) | Model identifiers, context, modalities, provider availability, and model-level pricing fields | Not an AI-product directory or usage/adoption ranking. API docs describe authenticated API access; defer until a key is justified and terms are reviewed. Pricing is provider/model-specific and can change. |
| [Google Search Console](https://developers.google.com/search/docs/monitor-debug/search-console-start) | Our own SEO analytics only | Impressions/clicks/queries for our verified site | Not a source for other AI tools' demand or popularity. Use only after verifying the site's ownership. |

## Public claim rules

- **New** means the date this directory first published a reviewed tool profile. It is not the product launch date.
- **Popular** and **Rising** are computed only from dated snapshots with at least two comparable published tools in a source/category cohort. Groups remain separate; no blended cross-source score is shown.
- **Rising** needs snapshots roughly seven days apart and a fresh latest sample. The interface explains the observed change (for example, `+40 GitHub stars in about 7 days`).
- **Pricing** is displayed only when a dated fact has a source URL and is still within its `valid_until` date. An absent/expired fact is shown as unverified, never guessed as free.
- Keep candidate intake, published tool profiles, evidence links, pricing facts, and time-series metrics in separate tables. Candidate discovery never publishes a listing.
- Store timestamps in UTC, keep source URLs and attribution with facts, honor provider terms/robots policies, and retain only the snapshot history needed for trend windows. Current scheduled cleanup keeps metric history for 90 days.

## Free-tier operating shape

GitHub Actions runs scheduled collection twice a day rather than from page requests. The server caches public catalog reads for five minutes. No LLM request, source crawl, or provider API call runs when a visitor opens a page. Monitor each provider's quotas and the database's current plan limits; free-tier terms and quotas can change.
