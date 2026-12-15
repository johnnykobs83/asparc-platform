-- =====================================================================
-- ASPARC platform – campaign bot (Dashboard → Marketing → Campaign bot)
--
-- The bot drafts; Johnny approves. Nothing is posted or emailed to clients
-- without an approval recorded here.
-- social_posts  : approval, the bot's draft marker, an uploaded photo/video
--                 (private storage) and what happened when it was published.
-- email_campaigns.approval_requested_at : when the bot asked for an OK.
-- ad_spend      : weekly ad spend Johnny types in (cost per booking).
-- bot_events    : the bot's activity log, also used so an alert or report
--                 is only sent once.
-- Safe to run more than once.
-- =====================================================================

alter table public.social_posts add column if not exists media_path text check (media_path is null or char_length(media_path) <= 200);
alter table public.social_posts add column if not exists bot_drafted_at timestamptz;
alter table public.social_posts add column if not exists approved_at timestamptz;
alter table public.social_posts add column if not exists approved_by text;
alter table public.social_posts add column if not exists pack_sent_at timestamptz;
alter table public.social_posts add column if not exists published_at timestamptz;
alter table public.social_posts add column if not exists publish_error text;
alter table public.email_campaigns add column if not exists approval_requested_at timestamptz;

create table if not exists public.ad_spend (
  id           uuid primary key default gen_random_uuid(),
  week_start   date not null,
  channel      text not null check (channel in ('google_ads', 'meta_ads')),
  amount_cents integer not null check (amount_cents >= 0 and amount_cents <= 10000000),
  entered_by   text,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (week_start, channel)
);

create table if not exists public.bot_events (
  id          uuid primary key default gen_random_uuid(),
  kind        text not null check (kind in ('run', 'draft', 'pack', 'publish', 'report', 'alert', 'approval_request', 'error')),
  dedupe_key  text unique check (dedupe_key is null or char_length(dedupe_key) <= 200),
  summary     text not null check (char_length(summary) <= 1000),
  detail      jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now()
);
create index if not exists bot_events_created_idx on public.bot_events (created_at desc);

do $$
declare t text;
begin
  foreach t in array array['ad_spend', 'bot_events'] loop
    if t = 'ad_spend' then
      execute format('drop trigger if exists %I on public.%I', t || '_set_updated_at', t);
      execute format('create trigger %I before update on public.%I for each row execute function public.set_updated_at()', t || '_set_updated_at', t);
    end if;
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('drop policy if exists %I on public.%I', t || '_admin_read', t);
    execute format('create policy %I on public.%I for select to authenticated using (public.is_admin())', t || '_admin_read', t);
    execute format('drop policy if exists %I on public.%I', t || '_admin_write', t);
    execute format('create policy %I on public.%I for all to authenticated using (public.is_admin()) with check (public.is_admin())', t || '_admin_write', t);
  end loop;
end $$;
