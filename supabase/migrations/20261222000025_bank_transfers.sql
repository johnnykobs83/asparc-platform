-- =====================================================================
-- ASPARC platform – bank transfer (PayID) payments for larger amounts
--
-- For anything over $200 the client can pay by bank transfer / PayID
-- instead of card, so ASPARC pays no card fees. The client gets a unique
-- reference; staff tick the transfer off when it lands in the bank, which
-- records the payment (and confirms an Academy place).
-- Safe to run more than once.
-- =====================================================================

create table if not exists public.bank_transfers (
  id                    uuid primary key default gen_random_uuid(),
  reference             text not null unique check (reference ~ '^ASP-[A-Z0-9]{6}$'),
  academy_enrolment_id  uuid references public.academy_enrolments (id) on delete set null,
  service_id            uuid references public.services (id) on delete set null,
  service_slug          text,
  customer_id           uuid references public.customers (id) on delete set null,
  payer_name            text not null check (char_length(payer_name) between 1 and 160),
  payer_email           text check (payer_email is null or payer_email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  payer_phone           text check (payer_phone is null or char_length(payer_phone) <= 32),
  description           text not null check (char_length(description) <= 300),
  amount_cents          integer not null check (amount_cents > 0),
  status                text not null default 'awaiting' check (status in ('awaiting', 'received', 'cancelled')),
  due_at                timestamptz not null,
  received_at           timestamptz,
  received_by           text,
  payment_id            uuid references public.payments (id) on delete set null,
  note                  text check (note is null or char_length(note) <= 300),
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now()
);
create index if not exists bank_transfers_status_idx on public.bank_transfers (status, created_at desc);
create index if not exists bank_transfers_academy_idx on public.bank_transfers (academy_enrolment_id);

-- Payments can now come from a bank transfer as well as Stripe.
do $$
declare c text;
begin
  for c in
    select conname from pg_constraint
    where conrelid = 'public.payments'::regclass and contype = 'c' and pg_get_constraintdef(oid) ilike '%provider%'
  loop
    execute format('alter table public.payments drop constraint %I', c);
  end loop;
  alter table public.payments add constraint payments_provider_check check (provider in ('stripe', 'bank_transfer'));
end $$;

do $$
declare t text := 'bank_transfers';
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
