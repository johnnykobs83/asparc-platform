-- =====================================================================
-- ASPARC platform – Performance Testing: tests staff build themselves.
--
-- perf_custom_tests : a test defined in the dashboard (name, unit, which
--   direction is better, plausible range, trials, left/right, protocol,
--   measurement noise, optional benchmarks with their source, program
--   exercises). Results use test_key = key (or key_left / key_right).
--   Built-in tests and their research norms stay in code.
-- Safe to run more than once.
-- =====================================================================

create table if not exists public.perf_custom_tests (
  id          uuid primary key default gen_random_uuid(),
  key         text not null unique check (key ~ '^x_[a-z0-9_]{2,30}$'),
  name        text not null check (char_length(name) between 2 and 80),
  short       text not null check (char_length(short) between 1 and 16),
  domain      text not null check (domain in ('speed', 'power', 'agility', 'fitness', 'mobility', 'strength', 'body')),
  unit        text not null check (char_length(unit) <= 12),
  higher      boolean not null default true,
  dp          integer not null default 1 check (dp between 0 and 3),
  min_value   double precision not null,
  max_value   double precision not null,
  trials      text not null default 'best' check (trials in ('best', 'none')),
  bilateral   boolean not null default false,
  noise       jsonb not null default '{}'::jsonb,
  norms       jsonb not null default '[]'::jsonb,
  protocol    jsonb not null default '{}'::jsonb,
  why         text check (why is null or char_length(why) <= 400),
  exercises   jsonb not null default '[]'::jsonb,
  status      text not null default 'active' check (status in ('active', 'archived')),
  created_by  text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  check (max_value > min_value)
);

drop trigger if exists perf_custom_tests_set_updated_at on public.perf_custom_tests;
create trigger perf_custom_tests_set_updated_at before update on public.perf_custom_tests for each row execute function public.set_updated_at();
alter table public.perf_custom_tests enable row level security;
alter table public.perf_custom_tests force row level security;
revoke all on public.perf_custom_tests from anon;
drop policy if exists perf_custom_tests_admin_read on public.perf_custom_tests;
create policy perf_custom_tests_admin_read on public.perf_custom_tests for select to authenticated using (public.is_admin());
drop policy if exists perf_custom_tests_admin_write on public.perf_custom_tests;
create policy perf_custom_tests_admin_write on public.perf_custom_tests for all to authenticated using (public.is_admin()) with check (public.is_admin());
