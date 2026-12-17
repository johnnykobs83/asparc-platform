-- =====================================================================
-- ASPARC platform – Performance Testing (rebuilt from the Base44
-- "Athlete Performance Profiling Platform", December 2026)
--
-- perf_teams     : squads (club teams, Academy groups) with an optional
--                  sign-up link athletes use to add their own details.
-- perf_athletes  : testing profile for a client (customers row): team,
--                  sex (needed for norms), position, dominant leg.
-- perf_sessions  : one testing day: which tests, which athletes.
-- perf_results   : one result per athlete per test per session.
-- perf_reports   : one report per athlete per session: ratings against
--                  research norms, commentary, a program staff choose to
--                  share, programs to buy, and a private link.
-- Norms and ratings live in code (lib/performance/catalog.ts) with their
-- references, so nobody can edit a research norm from the dashboard.
-- Safe to run more than once.
-- =====================================================================

create table if not exists public.perf_teams (
  id            uuid primary key default gen_random_uuid(),
  name          text not null check (char_length(name) between 2 and 80),
  age_group     text check (age_group is null or char_length(age_group) <= 30),
  season        text check (season is null or char_length(season) <= 30),
  colour        text not null default '#14519C' check (colour ~ '^#[0-9A-Fa-f]{6}$'),
  signup_token  text unique check (signup_token is null or char_length(signup_token) between 16 and 64),
  signup_open   boolean not null default false,
  notes         text check (notes is null or char_length(notes) <= 2000),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create table if not exists public.perf_athletes (
  id             uuid primary key default gen_random_uuid(),
  customer_id    uuid not null unique references public.customers (id) on delete cascade,
  team_id        uuid references public.perf_teams (id) on delete set null,
  sex            text check (sex is null or sex in ('M', 'F')),
  position       text check (position is null or char_length(position) <= 40),
  dominant_leg   text check (dominant_leg is null or dominant_leg in ('left', 'right', 'both')),
  squad_number   integer check (squad_number is null or squad_number between 0 and 999),
  status         text not null default 'active' check (status in ('active', 'injured', 'inactive')),
  notes          text check (notes is null or char_length(notes) <= 2000),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index if not exists perf_athletes_team_idx on public.perf_athletes (team_id);

create table if not exists public.perf_sessions (
  id           uuid primary key default gen_random_uuid(),
  name         text not null check (char_length(name) between 2 and 120),
  team_id      uuid references public.perf_teams (id) on delete set null,
  date         date not null,
  status       text not null default 'draft' check (status in ('draft', 'in_progress', 'completed')),
  location     text check (location is null or char_length(location) <= 120),
  surface      text check (surface is null or char_length(surface) <= 60),
  conditions   text check (conditions is null or char_length(conditions) <= 200),
  tester       text check (tester is null or char_length(tester) <= 120),
  tests        jsonb not null default '[]'::jsonb,
  athlete_ids  jsonb not null default '[]'::jsonb,
  notes        text check (notes is null or char_length(notes) <= 4000),
  created_by   text,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index if not exists perf_sessions_date_idx on public.perf_sessions (date desc);

create table if not exists public.perf_results (
  id           uuid primary key default gen_random_uuid(),
  session_id   uuid not null references public.perf_sessions (id) on delete cascade,
  customer_id  uuid not null references public.customers (id) on delete cascade,
  test_key     text not null check (char_length(test_key) between 2 and 40),
  value        double precision not null,
  trials       jsonb not null default '[]'::jsonb,
  extra        jsonb,
  status       text not null default 'completed' check (status in ('completed', 'invalid')),
  pain_flag    boolean not null default false,
  notes        text check (notes is null or char_length(notes) <= 1000),
  created_by   text,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (session_id, customer_id, test_key)
);
create index if not exists perf_results_customer_idx on public.perf_results (customer_id, test_key, created_at);

create table if not exists public.perf_reports (
  id                   uuid primary key default gen_random_uuid(),
  session_id           uuid not null references public.perf_sessions (id) on delete cascade,
  customer_id          uuid references public.customers (id) on delete set null,
  athlete_name         text not null check (char_length(athlete_name) between 2 and 120),
  athlete_email        text check (athlete_email is null or char_length(athlete_email) <= 254),
  status               text not null default 'draft' check (status in ('draft', 'ready')),
  evaluation           jsonb not null default '{}'::jsonb,
  narrative            jsonb not null default '{}'::jsonb,
  program              jsonb not null default '[]'::jsonb,
  program_shared       jsonb,
  program_shared_at    timestamptz,
  program_shared_by    text,
  offer_service_ids    jsonb not null default '[]'::jsonb,
  share_nonce          text check (share_nonce is null or char_length(share_nonce) <= 64),
  share_expires_at     timestamptz,
  emailed_at           timestamptz,
  viewed_at            timestamptz,
  opted_in_at          timestamptz,
  opt_in_choice        text check (opt_in_choice is null or opt_in_choice in ('program', 'book', 'buy')),
  purchase_service_id  uuid references public.services (id) on delete set null,
  purchase_clicked_at  timestamptz,
  created_by           text,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  unique (session_id, customer_id)
);
create index if not exists perf_reports_customer_idx on public.perf_reports (customer_id, created_at desc);

do $$
declare t text;
begin
  foreach t in array array['perf_teams', 'perf_athletes', 'perf_sessions', 'perf_results', 'perf_reports'] loop
    execute format('drop trigger if exists %I on public.%I', t || '_set_updated_at', t);
    execute format('create trigger %I before update on public.%I for each row execute function public.set_updated_at()', t || '_set_updated_at', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('drop policy if exists %I on public.%I', t || '_admin_read', t);
    execute format('create policy %I on public.%I for select to authenticated using (public.is_admin())', t || '_admin_read', t);
    execute format('drop policy if exists %I on public.%I', t || '_admin_write', t);
    execute format('create policy %I on public.%I for all to authenticated using (public.is_admin()) with check (public.is_admin())', t || '_admin_write', t);
  end loop;
end $$;
