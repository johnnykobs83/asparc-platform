-- =====================================================================
-- ASPARC platform – Movement Analysis: one report, many tests
--
-- movement_reports : one report per testing session for one athlete
--   (posture, jumps, sprint, squat... together). Holds the athlete's
--   private link, the combined commentary and PDF, opt-in status and the
--   training program. The program is only shown to the athlete once a
--   practitioner shares it (program_shared / program_shared_at).
-- movement_analyses.report_id : each analysed test belongs to a report.
-- Earlier single-test analyses become one-test reports with the same id,
-- so links already emailed keep working. Safe to run more than once.
-- =====================================================================

create table if not exists public.movement_reports (
  id                 uuid primary key default gen_random_uuid(),
  customer_id        uuid references public.customers (id) on delete set null,
  athlete_name       text not null check (char_length(athlete_name) between 2 and 120),
  athlete_email      text check (athlete_email is null or char_length(athlete_email) <= 254),
  status             text not null default 'draft' check (status in ('draft', 'ready')),
  narrative          jsonb not null default '{}'::jsonb,
  program            jsonb not null default '[]'::jsonb,
  program_shared     jsonb,
  program_shared_at  timestamptz,
  program_shared_by  text,
  offer_service_id   uuid references public.services (id) on delete set null,
  storage_consent    boolean not null default false,
  pdf_path           text,
  thumb_path         text,
  share_nonce        text check (share_nonce is null or char_length(share_nonce) <= 64),
  share_expires_at   timestamptz,
  emailed_at         timestamptz,
  viewed_at          timestamptz,
  opted_in_at        timestamptz,
  opt_in_choice      text check (opt_in_choice is null or opt_in_choice in ('program', 'book', 'paid')),
  created_by         text,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
create index if not exists movement_reports_customer_idx on public.movement_reports (customer_id, created_at desc);
create index if not exists movement_reports_created_idx on public.movement_reports (created_at desc);

alter table public.movement_analyses add column if not exists report_id uuid references public.movement_reports (id) on delete cascade;
create index if not exists movement_analyses_report_idx on public.movement_analyses (report_id, created_at);

do $$
declare t text := 'movement_reports';
begin
  execute format('drop trigger if exists %I on public.%I', t || '_set_updated_at', t);
  execute format('create trigger %I before update on public.%I for each row execute function public.set_updated_at()', t || '_set_updated_at', t);
  execute format('alter table public.%I enable row level security', t);
  execute format('alter table public.%I force row level security', t);
  execute format('revoke all on public.%I from anon', t);
  execute format('drop policy if exists %I on public.%I', t || '_admin_read', t);
  execute format('create policy %I on public.%I for select to authenticated using (public.is_admin())', t || '_admin_read', t);
  execute format('drop policy if exists %I on public.%I', t || '_admin_write', t);
  execute format('create policy %I on public.%I for all to authenticated using (public.is_admin()) with check (public.is_admin())', t || '_admin_write', t);
end $$;

-- Earlier single-test analyses: a report each, same id (their emailed links keep working).
-- Programs follow the new rule: hidden from the athlete until a practitioner shares them.
insert into public.movement_reports (id, customer_id, athlete_name, athlete_email, status, narrative, program, program_shared, program_shared_at,
  offer_service_id, storage_consent, pdf_path, thumb_path, share_nonce, share_expires_at, emailed_at, viewed_at, opted_in_at, opt_in_choice, created_by, created_at, updated_at)
select a.id, a.customer_id, a.athlete_name, a.athlete_email, 'ready', a.narrative, coalesce(a.rubric -> 'program', '[]'::jsonb), null, null,
  a.offer_service_id, a.storage_consent, a.pdf_path, a.thumb_path, a.share_nonce, a.share_expires_at, a.emailed_at, a.viewed_at, a.opted_in_at, a.opt_in_choice, a.created_by, a.created_at, a.updated_at
from public.movement_analyses a
where a.report_id is null
on conflict (id) do nothing;
update public.movement_analyses set report_id = id where report_id is null and exists (select 1 from public.movement_reports r where r.id = movement_analyses.id);
