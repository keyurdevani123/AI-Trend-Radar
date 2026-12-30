create extension if not exists pgcrypto;

create table if not exists public.submissions (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 100),
  url text not null check (char_length(url) <= 500),
  reason text not null check (char_length(reason) between 10 and 1000),
  submitter_email text check (submitter_email is null or char_length(submitter_email) <= 254),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  submitted_at timestamptz not null default now()
);

alter table public.submissions enable row level security;

-- Public clients receive no table grants. The server-only service role writes submissions.
revoke all on public.submissions from anon, authenticated;

create table if not exists public.submission_rate_limits (
  bucket_date date not null,
  ip_hash text not null,
  request_count integer not null check (request_count between 1 and 5),
  primary key (bucket_date, ip_hash)
);

alter table public.submission_rate_limits enable row level security;
revoke all on public.submission_rate_limits from anon, authenticated;

create or replace function public.consume_submission_rate_limit(
  p_bucket_date date,
  p_ip_hash text,
  p_limit integer
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  updated_count integer;
begin
  delete from public.submission_rate_limits
  where bucket_date < current_date - 30;

  insert into public.submission_rate_limits as current_limit (bucket_date, ip_hash, request_count)
  values (p_bucket_date, p_ip_hash, 1)
  on conflict (bucket_date, ip_hash) do update
  set request_count = current_limit.request_count + 1
  where current_limit.request_count < p_limit
  returning request_count into updated_count;

  return updated_count is not null;
end;
$$;

revoke all on function public.consume_submission_rate_limit(date, text, integer) from public, anon, authenticated;
grant execute on function public.consume_submission_rate_limit(date, text, integer) to service_role;

create table if not exists public.tool_candidates (
  id uuid primary key default gen_random_uuid(),
  repository_url text not null unique check (repository_url ~ '^https://github\.com/[^/]+/[^/]+$'),
  full_name text not null check (char_length(full_name) between 1 and 255),
  description text check (description is null or char_length(description) <= 1000),
  homepage_url text check (homepage_url is null or char_length(homepage_url) <= 500),
  owner_login text,
  language text,
  topics text[] not null default '{}',
  stars integer not null default 0 check (stars >= 0),
  forks integer not null default 0 check (forks >= 0),
  open_issues integer not null default 0 check (open_issues >= 0),
  github_created_at timestamptz,
  github_pushed_at timestamptz,
  discovery_query text not null,
  status text not null default 'pending' check (status in ('pending', 'reviewed', 'rejected')),
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);

create index if not exists tool_candidates_review_queue_idx
  on public.tool_candidates (status, last_seen_at desc);

alter table public.tool_candidates enable row level security;
revoke all on public.tool_candidates from anon, authenticated;

create table if not exists public.tool_candidate_snapshots (
  id uuid primary key default gen_random_uuid(),
  candidate_id uuid not null references public.tool_candidates(id) on delete cascade,
  captured_at timestamptz not null,
  stars integer not null check (stars >= 0),
  forks integer not null check (forks >= 0),
  open_issues integer not null check (open_issues >= 0),
  unique (candidate_id, captured_at)
);

create index if not exists tool_candidate_snapshots_series_idx
  on public.tool_candidate_snapshots (candidate_id, captured_at desc);

alter table public.tool_candidate_snapshots enable row level security;
revoke all on public.tool_candidate_snapshots from anon, authenticated;
