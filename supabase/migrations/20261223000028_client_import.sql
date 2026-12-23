-- Client import (Cliniko and other systems): remember where each imported client came from,
-- so an import can be re-run safely without creating duplicates.
alter table public.customers add column if not exists external_ref text;
create unique index if not exists customers_external_ref_key on public.customers (external_ref) where external_ref is not null;
