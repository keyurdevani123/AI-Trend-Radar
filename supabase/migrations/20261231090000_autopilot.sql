-- Autopilot: automated review, publishing, and maintenance.
-- Additive and safe to re-run. Apply after schema.sql and 20261230220000_public_catalog.sql.

-- 1. Provenance on public records ------------------------------------------------

alter table public.tools
  add column if not exists content_origin text not null default 'editorial',
  add column if not exists ai_model text,
  add column if not exists disabled_reason text;
alter table public.tools drop constraint if exists tools_content_origin_check;
alter table public.tools add constraint tools_content_origin_check
  check (content_origin in ('editorial', 'ai', 'template'));

alter table public.tool_sources
  add column if not exists verified_by text not null default 'editor',
  add column if not exists repo_pushed_at timestamptz,
  add column if not exists failed_checks integer not null default 0;
alter table public.tool_sources drop constraint if exists tool_sources_verified_by_check;
alter table public.tool_sources add constraint tool_sources_verified_by_check
  check (verified_by in ('editor', 'autopilot'));

-- A non-null license marks a pricing fact that autopilot derived from a repository licence.
alter table public.tool_pricing_facts add column if not exists license_spdx text;

-- 2. Candidate and submission workflow -------------------------------------------

alter table public.tool_candidates
  add column if not exists origin text not null default 'github_search',
  add column if not exists license_spdx text,
  add column if not exists hn_story_id text,
  add column if not exists draft jsonb,
  add column if not exists decision_reasons text[] not null default '{}',
  add column if not exists confidence numeric(4, 3),
  add column if not exists attempts integer not null default 0,
  add column if not exists evaluated_at timestamptz,
  add column if not exists evaluate_after timestamptz not null default 'epoch',
  add column if not exists tool_id uuid references public.tools(id) on delete set null;
alter table public.tool_candidates drop constraint if exists tool_candidates_status_check;
alter table public.tool_candidates add constraint tool_candidates_status_check
  check (status in ('pending', 'held', 'published', 'rejected', 'reviewed'));
alter table public.tool_candidates drop constraint if exists tool_candidates_origin_check;
alter table public.tool_candidates add constraint tool_candidates_origin_check
  check (origin in ('github_search', 'hacker_news', 'submission'));

create index if not exists tool_candidates_due_idx
  on public.tool_candidates (evaluate_after, stars desc)
  where status = 'pending';

alter table public.submissions
  add column if not exists draft jsonb,
  add column if not exists decision_reasons text[] not null default '{}',
  add column if not exists attempts integer not null default 0,
  add column if not exists evaluated_at timestamptz,
  add column if not exists tool_id uuid references public.tools(id) on delete set null;
alter table public.submissions drop constraint if exists submissions_status_check;
alter table public.submissions add constraint submissions_status_check
  check (status in ('pending', 'held', 'approved', 'published', 'rejected'));

-- 3. Settings and run history ----------------------------------------------------

create table if not exists public.autopilot_settings (
  id boolean primary key default true check (id),
  enabled boolean not null default true,
  max_publish_per_run integer not null default 12 check (max_publish_per_run between 0 and 50),
  min_stars integer not null default 300 check (min_stars between 0 and 1000000),
  min_confidence numeric(3, 2) not null default 0.80 check (min_confidence between 0.5 and 1),
  updated_at timestamptz not null default now()
);
insert into public.autopilot_settings (id) values (true) on conflict (id) do nothing;

create table if not exists public.pipeline_runs (
  id uuid primary key default gen_random_uuid(),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  status text not null default 'running' check (status in ('running', 'succeeded', 'partial', 'failed')),
  stats jsonb not null default '{}'::jsonb,
  errors text[] not null default '{}'
);
create index if not exists pipeline_runs_started_idx on public.pipeline_runs (started_at desc);

alter table public.autopilot_settings enable row level security;
alter table public.pipeline_runs enable row level security;
revoke all on public.autopilot_settings, public.pipeline_runs from anon, authenticated;
grant all on public.autopilot_settings, public.pipeline_runs to service_role;

-- 4. Categories broad enough for automatic classification ------------------------

insert into public.categories (slug, name, description, sort_order) values
  ('ai-agents', 'AI Agents', 'Assistants and frameworks that plan and carry out multi-step tasks.', 6),
  ('local-ai', 'Local AI', 'Run models privately on your own computer or server.', 7),
  ('video', 'Video', 'Generate, edit, caption, and repurpose video.', 8),
  ('knowledge-search', 'Knowledge & Search', 'Chat with documents, search knowledge, and build retrieval systems.', 9),
  ('ai-infrastructure', 'AI Infrastructure', 'Libraries, gateways, training, evaluation, and serving for AI apps.', 10),
  ('data-analytics', 'Data & Analytics', 'Ask questions of data, extract it, and build reports.', 11)
on conflict do nothing;

-- 5. One comparable window per source, computed in the database ------------------
-- Pages read at most one row per verified source instead of every raw snapshot.

create or replace view public.tool_metric_windows with (security_invoker = true) as
select
  s.tool_id,
  s.id as source_id,
  s.source_type,
  s.source_url,
  s.repo_pushed_at,
  latest.metric_key,
  latest.metric_value as latest_value,
  latest.captured_at as latest_at,
  baseline.metric_value as baseline_value,
  baseline.captured_at as baseline_at
from public.tool_sources s
join public.tools t on t.id = s.tool_id and t.status = 'published'
cross join lateral (
  select m.metric_key, m.metric_value, m.captured_at
  from public.tool_metric_snapshots m
  where m.source_id = s.id
    and m.metric_key = case s.source_type when 'github' then 'stars' else 'hn_points' end
  order by m.captured_at desc
  limit 1
) latest
left join lateral (
  select m.metric_value, m.captured_at
  from public.tool_metric_snapshots m
  where m.source_id = s.id
    and m.metric_key = latest.metric_key
    and m.captured_at between latest.captured_at - interval '9 days'
                          and latest.captured_at - interval '6 days'
  order by abs(extract(epoch from (latest.captured_at - interval '7 days' - m.captured_at)))
  limit 1
) baseline on true
where s.verified_at is not null
  and s.source_type in ('github', 'hacker_news');

revoke all on public.tool_metric_windows from anon, authenticated;
grant select on public.tool_metric_windows to service_role;

-- 6. Atomic publishing -----------------------------------------------------------
-- Creates the listing, its evidence, licence pricing, and metric history together.
-- Used by the scheduled pipeline ('autopilot') and the one-click admin button ('admin').

create or replace function public.publish_listing(
  p_profile jsonb,
  p_actor text,
  p_candidate_id uuid default null,
  p_submission_id uuid default null
)
returns jsonb
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_candidate public.tool_candidates;
  v_submission public.submissions;
  v_category uuid;
  v_tool uuid;
  v_source uuid;
  v_repo_source uuid;
  v_url text := p_profile->>'canonical_url';
  v_url_key text;
  v_slug text := p_profile->>'slug';
  v_suffix integer := 1;
  v_license text := nullif(p_profile->>'open_source_license', '');
  v_verifier text := case when p_actor = 'admin' then 'editor' else 'autopilot' end;
begin
  if p_actor not in ('admin', 'autopilot') then
    raise exception 'Unknown publishing actor.';
  end if;
  if (p_candidate_id is null) = (p_submission_id is null) then
    raise exception 'Provide exactly one candidate or submission.';
  end if;

  if p_candidate_id is not null then
    select * into v_candidate from public.tool_candidates where id = p_candidate_id for update;
    if not found or v_candidate.status not in ('pending', 'held') then
      return jsonb_build_object('outcome', 'not_reviewable');
    end if;
  else
    select * into v_submission from public.submissions where id = p_submission_id for update;
    if not found or v_submission.status not in ('pending', 'held') then
      return jsonb_build_object('outcome', 'not_reviewable');
    end if;
  end if;

  v_url_key := regexp_replace(lower(v_url), '^https://(www\.)?|/+$', '', 'g');
  select t.id into v_tool from public.tools t
  where regexp_replace(lower(t.canonical_url), '^https://(www\.)?|/+$', '', 'g') = v_url_key
     or exists (
       select 1 from public.tool_sources s
       where s.tool_id = t.id and s.source_type = 'github'
         and lower(s.external_id) = lower(v_candidate.full_name)
     )
  limit 1;
  if v_tool is not null then
    update public.tool_candidates
      set status = 'rejected', decision_reasons = array['duplicate'], tool_id = v_tool,
          evaluated_at = now(), draft = null
      where id = p_candidate_id;
    update public.submissions
      set status = 'rejected', decision_reasons = array['duplicate'], tool_id = v_tool, evaluated_at = now()
      where id = p_submission_id;
    return jsonb_build_object('outcome', 'duplicate', 'tool_id', v_tool);
  end if;

  select id into v_category from public.categories
  where slug = p_profile->>'category_slug' and is_active;
  if v_category is null then
    raise exception 'Unknown category "%".', p_profile->>'category_slug';
  end if;

  while exists (select 1 from public.tools where slug = v_slug) loop
    v_suffix := v_suffix + 1;
    v_slug := (p_profile->>'slug') || '-' || v_suffix;
  end loop;

  insert into public.tools (
    slug, name, canonical_url, category_id, one_liner, description, audience, use_cases,
    limitations, status, content_origin, ai_model, editorial_checked_at
  ) values (
    v_slug, p_profile->>'name', v_url, v_category, p_profile->>'one_liner',
    p_profile->>'description', coalesce(p_profile->>'audience', ''),
    array(select jsonb_array_elements_text(coalesce(p_profile->'use_cases', '[]'::jsonb))),
    coalesce(p_profile->>'limitations', ''), 'published',
    coalesce(p_profile->>'content_origin', 'ai'), p_profile->>'ai_model',
    case when p_actor = 'admin' then now() end
  ) returning id into v_tool;

  insert into public.tool_sources (tool_id, source_type, label, source_url, verified_at, verified_by)
  values (v_tool, 'official', 'Official website', v_url, now(), v_verifier)
  returning id into v_source;

  if p_candidate_id is not null then
    insert into public.tool_sources (
      tool_id, source_type, label, source_url, external_id, verified_at, verified_by, repo_pushed_at
    ) values (
      v_tool, 'github', 'GitHub repository', v_candidate.repository_url, v_candidate.full_name,
      now(), v_verifier, v_candidate.github_pushed_at
    ) returning id into v_repo_source;

    if v_candidate.hn_story_id is not null then
      insert into public.tool_sources (
        tool_id, source_type, label, source_url, external_id, verified_at, verified_by
      ) values (
        v_tool, 'hacker_news', 'Hacker News discussion',
        'https://news.ycombinator.com/item?id=' || v_candidate.hn_story_id,
        v_candidate.hn_story_id, now(), v_verifier
      );
    end if;

    if v_license is not null then
      if v_candidate.repository_url <> v_url then
        insert into public.tool_sources (tool_id, source_type, label, source_url, verified_at, verified_by)
        values (v_tool, 'official', 'Repository licence', v_candidate.repository_url, now(), v_verifier)
        returning id into v_source;
      end if;
      insert into public.tool_pricing_facts (
        tool_id, source_id, pricing_model, plan_label, checked_at, valid_until, license_spdx
      ) values (
        v_tool, v_source, 'free', 'Free, open source (' || v_license || ')',
        now(), now() + interval '30 days', v_license
      );
    end if;

    -- The candidate history describes the same repository, so growth is known from day one.
    insert into public.tool_metric_snapshots (tool_id, source_id, metric_key, metric_value, captured_at)
    select v_tool, v_repo_source, metric.key, metric.value, h.captured_at
    from public.tool_candidate_snapshots h
    cross join lateral (values ('stars', h.stars), ('forks', h.forks)) as metric(key, value)
    where h.candidate_id = p_candidate_id
    on conflict do nothing;

    update public.tool_candidates
      set status = 'published', tool_id = v_tool, evaluated_at = now(), draft = null
      where id = p_candidate_id;
  else
    update public.submissions
      set status = 'published', tool_id = v_tool, evaluated_at = now(), draft = null
      where id = p_submission_id;
  end if;

  insert into public.admin_audit (actor, action, entity_type, entity_id, details)
  values (p_actor, 'publish', 'tool', v_tool, jsonb_build_object(
    'candidate_id', p_candidate_id, 'submission_id', p_submission_id,
    'content_origin', p_profile->>'content_origin', 'evidence', p_profile->'evidence'
  ));
  return jsonb_build_object('outcome', 'published', 'tool_id', v_tool, 'slug', v_slug);
end;
$$;

-- Undo for one listing. The linked candidate stays rejected, so autopilot never re-adds it.
create or replace function public.unpublish_listing(p_tool_id uuid, p_reason text, p_actor text)
returns boolean
language plpgsql
set search_path = public, pg_temp
as $$
begin
  update public.tools set status = 'disabled', disabled_reason = left(p_reason, 300)
  where id = p_tool_id and status = 'published';
  if not found then return false; end if;
  update public.tool_candidates set status = 'rejected', decision_reasons = array['removed']
  where tool_id = p_tool_id and status = 'published';
  insert into public.admin_audit (actor, action, entity_type, entity_id, details)
  values (p_actor, 'unpublish', 'tool', p_tool_id, jsonb_build_object('reason', p_reason));
  return true;
end;
$$;

-- 7. Batched repository maintenance ----------------------------------------------
-- p_rows: [{source_id, found, archived, stars, forks, pushed_at, license_spdx}]

create or replace function public.record_repository_checks(p_rows jsonb, p_captured_at timestamptz)
returns jsonb
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_recorded integer;
  v_retired integer := 0;
  v_tool record;
begin
  create temporary table repository_checks on commit drop as
  select r.source_id, s.tool_id, r.found, coalesce(r.archived, false) as archived,
         r.stars, r.forks, r.pushed_at, r.license_spdx
  from jsonb_to_recordset(p_rows) as r(
    source_id uuid, found boolean, archived boolean, stars bigint, forks bigint,
    pushed_at timestamptz, license_spdx text
  )
  join public.tool_sources s on s.id = r.source_id and s.source_type = 'github';

  insert into public.tool_metric_snapshots (tool_id, source_id, metric_key, metric_value, captured_at)
  select c.tool_id, c.source_id, metric.key, metric.value, p_captured_at
  from repository_checks c
  cross join lateral (values ('stars', c.stars), ('forks', c.forks)) as metric(key, value)
  where c.found and metric.value is not null
  on conflict do nothing;
  get diagnostics v_recorded = row_count;

  update public.tool_sources s
  set failed_checks = case when c.found then 0 else s.failed_checks + 1 end,
      repo_pushed_at = case when c.found then c.pushed_at else s.repo_pushed_at end
  from repository_checks c where s.id = c.source_id;

  -- Renew licence pricing while the licence is unchanged; otherwise let it end now.
  update public.tool_pricing_facts p
  set checked_at = case when p.license_spdx = c.license_spdx then p_captured_at else p.checked_at end,
      valid_until = case when p.license_spdx = c.license_spdx
        then p_captured_at + interval '30 days'
        else greatest(p.checked_at + interval '1 second', least(p.valid_until, p_captured_at)) end
  from repository_checks c
  where c.found and p.tool_id = c.tool_id and p.license_spdx is not null
    and p.valid_until > p_captured_at;

  -- Only listings that autopilot created may be retired by autopilot.
  for v_tool in
    select t.id, case when c.archived then 'Repository was archived by its maintainers.'
                      else 'Repository was unreachable for three checks in a row.' end as reason
    from repository_checks c
    join public.tool_sources s on s.id = c.source_id
    join public.tools t on t.id = c.tool_id
    where t.status = 'published' and t.content_origin <> 'editorial'
      and (c.archived or s.failed_checks >= 3)
  loop
    if public.unpublish_listing(v_tool.id, v_tool.reason, 'autopilot') then
      v_retired := v_retired + 1;
    end if;
  end loop;

  drop table repository_checks;
  return jsonb_build_object('recorded', v_recorded, 'retired', v_retired);
end;
$$;

revoke all on function public.publish_listing(jsonb, text, uuid, uuid) from public, anon, authenticated;
revoke all on function public.unpublish_listing(uuid, text, text) from public, anon, authenticated;
revoke all on function public.record_repository_checks(jsonb, timestamptz) from public, anon, authenticated;
grant execute on function public.publish_listing(jsonb, text, uuid, uuid) to service_role;
grant execute on function public.unpublish_listing(uuid, text, text) to service_role;
grant execute on function public.record_repository_checks(jsonb, timestamptz) to service_role;

-- Make the new objects visible to the REST API immediately.
notify pgrst, 'reload schema';
