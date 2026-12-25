-- Anonymous website visit counting for the daily summary: page views, first visit of the day per device,
-- Book online / call / email clicks and tracked-link clicks. No IP address, cookie or browser details are kept.
create table if not exists public.site_events (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  kind text not null check (kind in ('view', 'book_click', 'call_click', 'email_click', 'link_click')),
  path text not null check (char_length(path) between 1 and 200),
  source text not null default 'Direct' check (char_length(source) between 1 and 40),
  device text not null default 'desktop' check (device in ('mobile', 'tablet', 'desktop')),
  visitor boolean not null default false
);
create index if not exists site_events_created_idx on public.site_events (created_at desc);
alter table public.site_events enable row level security;
-- No policies: only the server (service role) reads and writes.
