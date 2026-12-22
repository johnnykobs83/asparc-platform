-- =====================================================================
-- ASPARC platform – time off for practitioners (leave, sick days, etc.)
--
-- Blocks whole days, weeks or part of a day for one practitioner, or for
-- everyone (practitioner_id null = clinic closed, e.g. a public holiday).
-- Online booking never offers a time inside a block; staff can't book or
-- move a booking into one either. Existing bookings are left alone – the
-- dashboard lists any that clash so staff can move or cancel them.
-- Safe to run more than once.
-- =====================================================================

create table if not exists public.practitioner_time_off (
  id               uuid primary key default gen_random_uuid(),
  practitioner_id  uuid references public.practitioners (id) on delete cascade,
  starts_at        timestamptz not null,
  ends_at          timestamptz not null,
  all_day          boolean not null default true,
  reason           text not null default 'leave' check (reason in ('leave', 'sick', 'training', 'personal', 'public_holiday', 'other')),
  note             text check (note is null or char_length(note) <= 300),
  created_by       text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  check (ends_at > starts_at),
  check (ends_at - starts_at <= interval '366 days')
);
create index if not exists practitioner_time_off_when_idx on public.practitioner_time_off (ends_at, starts_at);
create index if not exists practitioner_time_off_who_idx on public.practitioner_time_off (practitioner_id, ends_at);

do $$
declare t text := 'practitioner_time_off';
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
