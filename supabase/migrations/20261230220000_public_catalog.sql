create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  name text not null unique check (char_length(name) between 1 and 80),
  description text not null default '',
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.tools (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  name text not null check (char_length(name) between 1 and 120),
  canonical_url text not null unique check (canonical_url ~ '^https://'),
  category_id uuid not null references public.categories(id) on delete restrict,
  one_liner text not null check (char_length(one_liner) between 1 and 240),
  description text not null check (char_length(description) between 1 and 3000),
  audience text not null default '',
  use_cases text[] not null default '{}',
  limitations text not null default '',
  status text not null default 'draft' check (status in ('draft', 'published', 'disabled')),
  editorial_checked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  search_document tsvector not null default ''::tsvector
);

create index if not exists tools_published_category_created_idx
  on public.tools (category_id, created_at desc)
  where status = 'published';
create index if not exists tools_search_document_idx
  on public.tools using gin (search_document);

create table if not exists public.tool_sources (
  id uuid primary key default gen_random_uuid(),
  tool_id uuid not null references public.tools(id) on delete cascade,
  source_type text not null check (
    source_type in ('official', 'github', 'hacker_news', 'product_hunt', 'hugging_face', 'openrouter')
  ),
  label text not null check (char_length(label) between 1 and 120),
  source_url text not null check (source_url ~ '^https://'),
  external_id text,
  verified_at timestamptz,
  created_at timestamptz not null default now(),
  unique (tool_id, source_type, source_url),
  unique (tool_id, id)
);

create index if not exists tool_sources_tool_type_idx
  on public.tool_sources (tool_id, source_type);

create table if not exists public.tool_pricing_facts (
  id uuid primary key default gen_random_uuid(),
  tool_id uuid not null references public.tools(id) on delete cascade,
  source_id uuid not null,
  pricing_model text not null check (
    pricing_model in ('free', 'freemium', 'paid', 'usage_based', 'contact_sales')
  ),
  plan_label text not null check (char_length(plan_label) between 1 and 120),
  amount numeric(12, 4) check (amount is null or amount >= 0),
  currency text check (currency is null or currency ~ '^[A-Z]{3}$'),
  billing_period text check (
    billing_period is null or billing_period in ('month', 'year', 'usage', 'one_time')
  ),
  checked_at timestamptz not null,
  valid_until timestamptz not null,
  foreign key (tool_id, source_id) references public.tool_sources(tool_id, id) on delete cascade,
  check (valid_until > checked_at),
  check ((amount is null) = (currency is null))
);

create index if not exists tool_pricing_current_idx
  on public.tool_pricing_facts (tool_id, valid_until desc);

create table if not exists public.tool_metric_snapshots (
  id uuid primary key default gen_random_uuid(),
  tool_id uuid not null,
  source_id uuid not null,
  metric_key text not null check (
    metric_key in ('stars', 'forks', 'hn_points', 'hn_comments', 'product_hunt_votes', 'downloads', 'model_downloads')
  ),
  metric_value bigint not null check (metric_value >= 0),
  captured_at timestamptz not null,
  foreign key (tool_id, source_id) references public.tool_sources(tool_id, id) on delete cascade,
  unique (source_id, metric_key, captured_at)
);

create index if not exists tool_metric_series_idx
  on public.tool_metric_snapshots (source_id, metric_key, captured_at desc);

create table if not exists public.admin_audit (
  id uuid primary key default gen_random_uuid(),
  actor text not null,
  action text not null,
  entity_type text not null,
  entity_id uuid not null,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists admin_audit_entity_idx
  on public.admin_audit (entity_type, entity_id, created_at desc);

create or replace function public.set_catalog_tool_fields()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  new.updated_at = now();
  new.search_document :=
    setweight(to_tsvector('english'::regconfig, coalesce(new.name, '')), 'A') ||
    setweight(to_tsvector('english'::regconfig, coalesce(new.one_liner, '')), 'A') ||
    setweight(to_tsvector('english'::regconfig, coalesce(new.description, '')), 'B') ||
    setweight(to_tsvector('english'::regconfig, coalesce(new.audience, '')), 'B') ||
    setweight(to_tsvector('english'::regconfig, coalesce(array_to_string(new.use_cases, ' '), '')), 'B') ||
    setweight(to_tsvector('english'::regconfig, coalesce(new.limitations, '')), 'C');
  return new;
end;
$$;

drop trigger if exists tools_set_updated_at on public.tools;
drop trigger if exists tools_set_fields on public.tools;
create trigger tools_set_fields
before insert or update on public.tools
for each row execute function public.set_catalog_tool_fields();

alter table public.categories enable row level security;
alter table public.tools enable row level security;
alter table public.tool_sources enable row level security;
alter table public.tool_pricing_facts enable row level security;
alter table public.tool_metric_snapshots enable row level security;
alter table public.admin_audit enable row level security;

drop policy if exists "Public reads categories with published tools" on public.categories;
create policy "Public reads categories with published tools"
  on public.categories for select to anon, authenticated
  using (
    is_active and exists (
      select 1 from public.tools
      where tools.category_id = categories.id and tools.status = 'published'
    )
  );

drop policy if exists "Public reads published tools" on public.tools;
create policy "Public reads published tools"
  on public.tools for select to anon, authenticated
  using (status = 'published');

drop policy if exists "Public reads published tool sources" on public.tool_sources;
create policy "Public reads published tool sources"
  on public.tool_sources for select to anon, authenticated
  using (
    exists (
      select 1 from public.tools
      where tools.id = tool_sources.tool_id and tools.status = 'published'
    )
  );

drop policy if exists "Public reads current published pricing" on public.tool_pricing_facts;
create policy "Public reads current published pricing"
  on public.tool_pricing_facts for select to anon, authenticated
  using (
    valid_until > now() and exists (
      select 1 from public.tools
      where tools.id = tool_pricing_facts.tool_id and tools.status = 'published'
    ) and exists (
      select 1 from public.tool_sources
      where tool_sources.id = tool_pricing_facts.source_id
        and tool_sources.tool_id = tool_pricing_facts.tool_id
        and tool_sources.source_type = 'official'
        and tool_sources.verified_at is not null
    )
  );

drop policy if exists "Public reads published tool metrics" on public.tool_metric_snapshots;
create policy "Public reads published tool metrics"
  on public.tool_metric_snapshots for select to anon, authenticated
  using (
    exists (
      select 1 from public.tools
      where tools.id = tool_metric_snapshots.tool_id and tools.status = 'published'
    ) and exists (
      select 1 from public.tool_sources
      where tool_sources.id = tool_metric_snapshots.source_id
        and tool_sources.tool_id = tool_metric_snapshots.tool_id
        and tool_sources.verified_at is not null
        and (
          (tool_metric_snapshots.metric_key in ('stars', 'forks') and tool_sources.source_type = 'github')
          or (tool_metric_snapshots.metric_key in ('hn_points', 'hn_comments') and tool_sources.source_type = 'hacker_news')
          or (tool_metric_snapshots.metric_key = 'product_hunt_votes' and tool_sources.source_type = 'product_hunt')
          or (tool_metric_snapshots.metric_key in ('downloads', 'model_downloads') and tool_sources.source_type = 'hugging_face')
        )
    )
  );

grant select on public.categories, public.tools, public.tool_sources,
  public.tool_pricing_facts, public.tool_metric_snapshots to anon, authenticated;
revoke all on public.admin_audit from anon, authenticated;

create or replace function public.search_public_tools(
  p_query text default null,
  p_category_slug text default null,
  p_pricing_model text default null,
  p_sort text default 'relevance',
  p_page integer default 1,
  p_page_size integer default 24
)
returns table (
  id uuid,
  slug text,
  name text,
  category text,
  category_slug text,
  one_liner text,
  canonical_url text,
  created_at timestamptz,
  pricing_model text,
  pricing_label text,
  pricing_amount numeric,
  pricing_currency text,
  pricing_period text,
  pricing_checked_at timestamptz,
  source_count bigint,
  total_count bigint
)
language sql
stable
security invoker
set search_path = public, pg_temp
as $$
  with eligible as (
    select
      t.id,
      t.slug,
      t.name,
      c.name as category,
      c.slug as category_slug,
      t.one_liner,
      t.canonical_url,
      t.created_at,
      coalesce((
        select jsonb_agg(jsonb_build_object(
          'model', p.pricing_model,
          'label', p.plan_label,
          'amount', p.amount,
          'currency', p.currency,
          'period', p.billing_period,
          'checkedAt', p.checked_at
        ) order by p.checked_at desc)->0
        from public.tool_pricing_facts p
        where p.tool_id = t.id and p.valid_until > now()
      ), '{}'::jsonb) as pricing,
      (select count(*) from public.tool_sources s where s.tool_id = t.id) as source_count,
      case
        when nullif(trim(coalesce(p_query, '')), '') is null then 0
        else ts_rank(t.search_document, websearch_to_tsquery('english', p_query))
      end as relevance
    from public.tools t
    join public.categories c on c.id = t.category_id
    where t.status = 'published'
      and c.is_active
      and (
        nullif(trim(coalesce(p_query, '')), '') is null
        or t.search_document @@ websearch_to_tsquery('english', p_query)
      )
      and (nullif(trim(coalesce(p_category_slug, '')), '') is null or c.slug = p_category_slug)
      and (
        nullif(trim(coalesce(p_pricing_model, '')), '') is null
        or exists (
          select 1 from public.tool_pricing_facts p
          where p.tool_id = t.id and p.valid_until > now() and p.pricing_model = p_pricing_model
        )
      )
  ),
  counted as (
    select eligible.*, count(*) over () as total_count
    from eligible
  )
  select
    counted.id,
    counted.slug,
    counted.name,
    counted.category,
    counted.category_slug,
    counted.one_liner,
    counted.canonical_url,
    counted.created_at,
    nullif(counted.pricing->>'model', '') as pricing_model,
    nullif(counted.pricing->>'label', '') as pricing_label,
    nullif(counted.pricing->>'amount', '')::numeric as pricing_amount,
    nullif(counted.pricing->>'currency', '') as pricing_currency,
    nullif(counted.pricing->>'period', '') as pricing_period,
    nullif(counted.pricing->>'checkedAt', '')::timestamptz as pricing_checked_at,
    counted.source_count,
    counted.total_count
  from counted
  order by
    case when p_sort = 'name' then counted.name end asc,
    case when p_sort = 'newest' then counted.created_at end desc,
    case when p_sort not in ('name', 'newest') then counted.relevance end desc,
    counted.name asc
  limit greatest(1, least(coalesce(p_page_size, 24), 48))
  offset (greatest(coalesce(p_page, 1), 1) - 1) * greatest(1, least(coalesce(p_page_size, 24), 48));
$$;

grant execute on function public.search_public_tools(text, text, text, text, integer, integer)
  to anon, authenticated, service_role;
