-- Client categories, e.g. "Body Tune" for clients brought across from Body Tune's Cliniko account.
alter table public.customers add column if not exists tags text[] not null default '{}';
create index if not exists customers_tags_idx on public.customers using gin (tags);
