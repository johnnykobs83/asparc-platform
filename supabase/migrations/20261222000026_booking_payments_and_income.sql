-- =====================================================================
-- ASPARC platform – how each booking was paid, plus one-off income
--
-- 1. Bookings: staff mark a booking paid and choose how – cash, card (the
--    clinic's card machine), online or bank transfer – so the revenue reports
--    can split clinic income by payment method. A booking paid online is
--    counted from the online payment record, never twice.
-- 2. Bookings: the reason for a discount (price_note already exists) is now
--    required by the app whenever the price differs from the list price.
-- 3. other_income: one-off income that has no booking, invoice or online
--    payment behind it (e.g. corporate work, a cash Academy casual).
-- Safe to run more than once.
-- =====================================================================

alter table public.appointments add column if not exists paid_cents integer check (paid_cents is null or paid_cents >= 0);
alter table public.appointments add column if not exists paid_method text check (paid_method is null or paid_method in ('cash', 'card', 'online', 'bank_transfer'));
alter table public.appointments add column if not exists paid_at timestamptz;
alter table public.appointments add column if not exists paid_by text;
create index if not exists appointments_paid_idx on public.appointments (paid_at) where paid_at is not null;

create table if not exists public.other_income (
  id            uuid primary key default gen_random_uuid(),
  received_on   date not null,
  area          text not null check (area in ('clinic', 'academy', 'clubs', 'other')),
  method        text not null check (method in ('cash', 'card', 'online', 'bank_transfer')),
  amount_cents  integer not null check (amount_cents > 0),
  description   text not null check (char_length(description) between 1 and 300),
  created_by    text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index if not exists other_income_date_idx on public.other_income (received_on desc);

do $$
declare t text := 'other_income';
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
