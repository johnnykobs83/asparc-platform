-- =====================================================================
-- ASPARC platform – Movement Analysis reports
--
-- movement_analyses : one row per analysed clip. Scores and commentary,
--   the athlete's private report link (nonce + expiry), opt-in status.
-- Storage bucket 'movement' (private): replay video, PDF report and key
--   frame, uploaded from the phone with signed links and only read through
--   short-lived signed links. Media is stored only with the athlete's consent.
-- Dashboard users read; the app restricts changes (lib/auth/rbac.ts).
-- Safe to run more than once.
-- =====================================================================

create table if not exists public.movement_analyses (
  id                uuid primary key default gen_random_uuid(),
  customer_id       uuid references public.customers (id) on delete set null,
  athlete_name      text not null check (char_length(athlete_name) between 2 and 120),
  athlete_email     text check (athlete_email is null or char_length(athlete_email) <= 254),
  movement          text not null check (movement in ('squat', 'run', 'land', 'slsq', 'hinge', 'custom')),
  view              text not null check (view in ('side', 'front')),
  duration_s        numeric not null default 0,
  quality           numeric not null default 0,
  summary           jsonb not null default '{}'::jsonb,
  moments           jsonb not null default '[]'::jsonb,
  rubric            jsonb not null default '{}'::jsonb,
  narrative         jsonb not null default '{}'::jsonb,
  score             integer check (score is null or score between 0 and 100),
  band              text not null default 'Not rated',
  offer_service_id  uuid references public.services (id) on delete set null,
  storage_consent   boolean not null default false,
  video_path        text,
  pdf_path          text,
  thumb_path        text,
  share_nonce       text check (share_nonce is null or char_length(share_nonce) <= 64),
  share_expires_at  timestamptz,
  emailed_at        timestamptz,
  viewed_at         timestamptz,
  opted_in_at       timestamptz,
  opt_in_choice     text check (opt_in_choice is null or opt_in_choice in ('program', 'book', 'paid')),
  created_by        text,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create index if not exists movement_analyses_customer_idx on public.movement_analyses (customer_id, created_at desc);
create index if not exists movement_analyses_created_idx on public.movement_analyses (created_at desc);

do $$
declare t text := 'movement_analyses';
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

-- Private bucket: 50 MB per file; videos, PDFs and images only. No public access.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('movement', 'movement', false, 52428800, array['video/mp4', 'video/webm', 'video/quicktime', 'application/pdf', 'image/jpeg', 'image/png'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
