# Curating the published catalog

The seed script creates drafts and unverified official links. Nothing is published by candidate discovery or by running the seed script. Review a tool's current product claims and exact source URLs before running any SQL below in the Supabase SQL editor.

## Verify and publish a starter listing

Find its slug and source row:

```sql
select t.id, t.slug, t.name, t.status, s.id as source_id, s.source_url, s.verified_at
from public.tools t
left join public.tool_sources s on s.tool_id = t.id
where t.slug = 'example-tool';
```

After checking the product and source, mark that exact source as verified and publish the profile:

```sql
do $$
declare
  target_tool uuid;
begin
  select id into target_tool
  from public.tools
  where slug = 'example-tool'
  for update;

  if target_tool is null then
    raise exception 'No tool found for the requested slug.';
  end if;

  update public.tool_sources
  set verified_at = now()
  where tool_id = target_tool
    and source_type = 'official'
    and source_url = 'https://vendor.example/pricing';

  if not found then
    raise exception 'No exact official source URL matched; nothing was published.';
  end if;

  update public.tools
  set status = 'published',
      editorial_checked_at = now()
  where id = target_tool;
end $$;
```

Replace the example slug and URL with values you personally checked. Do not mark unrelated or merely suggested links verified. The app displays current pricing only when its `source_id` points to a verified `official` source; the source row's URL is the evidence URL.

## Link a source for trend metrics

After the tool is published, a curator can link an exact GitHub repository or Hacker News story. Verify the relationship manually first. The identifier and URL must agree or the scheduled collector skips the record.

```sql
insert into public.tool_sources (
  tool_id, source_type, label, source_url, external_id, verified_at
)
select id, 'github', 'Official source repository',
       'https://github.com/owner/repository', 'owner/repository', now()
from public.tools
where slug = 'example-tool' and status = 'published'
on conflict (tool_id, source_type, source_url)
do update set external_id = excluded.external_id, verified_at = excluded.verified_at;
```

For a Hacker News story, use `source_type = 'hacker_news'`, the canonical URL `https://news.ycombinator.com/item?id=12345`, and `external_id = '12345'`. Collection runs twice daily. The first snapshot establishes a baseline; rising signals need a later sample about seven days afterward and at least one comparable tool in the same source/category group.
