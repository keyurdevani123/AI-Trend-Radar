# Data source policy

Use the source that is authoritative for the specific claim. A discovery signal is not evidence that a product is safe, useful, popular, or correctly priced.

| Source | Use | What it can support | Limits / implementation |
| --- | --- | --- | --- |
| Official vendor/product/pricing pages | Primary tool facts | Product name, official URL, published use cases, current plan/pricing terms | Human review; record the exact source URL, `checked_at`, and a short validity window. Do not scrape or republish full marketing copy without checking the provider's terms. |
| [GitHub REST repository search](https://docs.github.com/en/rest/search/search#search-repositories) | Candidate discovery | Repository metadata, topics, created/pushed dates, stars, forks | Stars/forks describe a repository, not adoption of the vendor's product. Results stay in `tool_candidates` until they pass the autopilot checks. Search has a separate authenticated quota of about 30 requests a minute; a run uses 16. |
| [GitHub REST repository endpoint](https://docs.github.com/en/rest/repos/repos#get-a-repository) | Metrics for verified GitHub sources | Dated stars, forks, licence, and last update for a linked repository | Only collect from `tool_sources` linked to published tools with `verified_at`. Store immutable snapshots and compare GitHub metrics only with the same metric/source/category. |
| [Official Hacker News Firebase API](https://github.com/HackerNews/API) | Launch discovery and discussion signal | "Show HN" posts that link straight to a repository; dated points and comments | A story's discussion is not product adoption. Never match by title alone or combine HN points with GitHub stars. Public API needs no key; poll gently and handle missing/deleted stories. |
| [Hugging Face Hub API](https://huggingface.co/docs/hub/api) | Open-model discovery (later) | Public model, dataset, and Space metadata; model-specific downloads when available | A Hub model/Space is not necessarily a complete product. Preserve model-card and license links and keep download metrics separate by repo and time window. Public API rate limits still apply. |
| [Product Hunt API v2](https://api.producthunt.com/v2/docs) | Potential launch discovery (later) | Public launch/post metadata | Requires an access token. The API documentation says it must not be used commercially without contacting Product Hunt. Do not enable in a monetized product until written access/usage permission is confirmed. |
| [OpenRouter model catalog](https://openrouter.ai/docs/api/api-reference/models/list-all-models-and-their-properties) | Optional model/API comparison (later) | Model identifiers, context, modalities, provider availability, and model-level pricing fields | Not an AI-product directory or usage/adoption ranking. API docs describe authenticated API access; defer until a key is justified and terms are reviewed. Pricing is provider/model-specific and can change. |
| [Google Search Console](https://developers.google.com/search/docs/monitor-debug/search-console-start) | Our own SEO analytics only | Impressions/clicks/queries for our verified site | Not a source for other AI tools' demand or popularity. Use only after verifying the site's ownership. |

## Public claim rules

- **New** is the date a tool was added to this directory, not its launch date.
- **Popular** ranks by total GitHub stars. **Rising** ranks by star growth over about seven days, relative to project size. Other metrics are never blended in.
- Growth is shown only when a snapshot from six to nine days earlier exists, and only while the latest one is under three days old.
- **Pricing** needs a dated fact with a source that has not expired. A missing fact is shown as unverified, never guessed. Open-source licences are read from GitHub.
- Automatic listings say that no person has reviewed them. Only an edit or approval in `/admin` changes that.
- Times are stored in UTC. Star history is kept for 90 days, and 14 days for candidates.

How candidates are judged is described in [autopilot.md](autopilot.md).
