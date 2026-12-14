-- =====================================================================
-- ASPARC platform – in-house marketing (Dashboard → Marketing)
--
-- marketing_links : short tracked links (asparc.com.au/go/<slug>) for each
--                   channel – Google profile, ads, Instagram bio, flyers (QR).
-- promo_codes     : offer codes people enter when booking online.
-- email_campaigns / email_sends : news emails, sent only to people who opted
--                   in to marketing; one row per recipient so a send can
--                   resume without anyone getting it twice.
-- review_requests : one Google review request per visit (same email for
--                   everyone – no incentives, no filtering of unhappy clients).
-- social_posts    : the social media planner.
-- leads/appointments.attribution : where the person came from (30-day cookie).
-- Safe to run more than once.
-- =====================================================================

alter table public.customers add column if not exists marketing_unsubscribed_at timestamptz;
alter table public.customers add column if not exists review_opt_out boolean not null default false;
alter table public.leads add column if not exists attribution jsonb;
alter table public.appointments add column if not exists attribution jsonb;
alter table public.appointments add column if not exists promo_code text;

create table if not exists public.marketing_links (
  id              uuid primary key default gen_random_uuid(),
  slug            text not null unique check (slug ~ '^[a-z0-9-]{2,40}$'),
  name            text not null check (char_length(name) between 2 and 120),
  channel         text not null,
  campaign        text check (campaign is null or char_length(campaign) <= 80),
  destination     text not null check (destination ~ '^/[^/]' or destination = '/'),
  clicks          integer not null default 0,
  last_clicked_at timestamptz,
  active          boolean not null default true,
  created_by      text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create table if not exists public.promo_codes (
  id               uuid primary key default gen_random_uuid(),
  code             text not null unique check (code ~ '^[A-Z0-9-]{3,24}$'),
  description      text not null check (char_length(description) between 2 and 200),
  discount_type    text not null check (discount_type in ('percent', 'amount')),
  discount_value   integer not null check (discount_value > 0),
  service_slugs    jsonb not null default '[]'::jsonb,
  starts_on        date,
  ends_on          date,
  max_uses         integer check (max_uses is null or max_uses > 0),
  uses             integer not null default 0,
  first_visit_only boolean not null default false,
  campaign         text check (campaign is null or char_length(campaign) <= 80),
  active           boolean not null default true,
  created_by       text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

create table if not exists public.email_campaigns (
  id            uuid primary key default gen_random_uuid(),
  name          text not null check (char_length(name) between 2 and 120),
  subject       text not null check (char_length(subject) between 2 and 150),
  preheader     text check (preheader is null or char_length(preheader) <= 200),
  heading       text not null check (char_length(heading) between 2 and 150),
  body          text not null check (char_length(body) <= 8000),
  cta_label     text check (cta_label is null or char_length(cta_label) <= 60),
  cta_url       text check (cta_url is null or char_length(cta_url) <= 500),
  status        text not null default 'draft' check (status in ('draft', 'sending', 'sent')),
  recipients    integer not null default 0,
  sent_count    integer not null default 0,
  failed_count  integer not null default 0,
  test_sent_at  timestamptz,
  started_at    timestamptz,
  sent_at       timestamptz,
  sent_by       text,
  created_by    text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create table if not exists public.email_sends (
  id           uuid primary key default gen_random_uuid(),
  campaign_id  uuid not null references public.email_campaigns (id) on delete cascade,
  customer_id  uuid references public.customers (id) on delete set null,
  email        text not null,
  status       text not null default 'queued' check (status in ('queued', 'sent', 'failed', 'skipped')),
  provider_id  text,
  error        text,
  sent_at      timestamptz,
  created_at   timestamptz not null default now(),
  unique (campaign_id, email)
);
create index if not exists email_sends_campaign_idx on public.email_sends (campaign_id, status);
create index if not exists email_sends_sent_idx on public.email_sends (sent_at);

create table if not exists public.review_requests (
  id             uuid primary key default gen_random_uuid(),
  customer_id    uuid not null references public.customers (id) on delete cascade,
  appointment_id uuid unique references public.appointments (id) on delete set null,
  email          text not null,
  status         text not null check (status in ('sent', 'failed', 'skipped')),
  error          text,
  sent_at        timestamptz,
  created_by     text,
  created_at     timestamptz not null default now()
);
create index if not exists review_requests_customer_idx on public.review_requests (customer_id, created_at desc);

create table if not exists public.social_posts (
  id          uuid primary key default gen_random_uuid(),
  post_date   date not null,
  channel     text not null check (channel in ('instagram', 'facebook', 'google', 'tiktok', 'other')),
  format      text not null check (format in ('reel', 'carousel', 'image', 'story', 'post')),
  title       text not null check (char_length(title) between 2 and 120),
  caption     text not null default '' check (char_length(caption) <= 2200),
  hashtags    text not null default '' check (char_length(hashtags) <= 600),
  status      text not null default 'idea' check (status in ('idea', 'draft', 'ready', 'posted')),
  media_url   text check (media_url is null or char_length(media_url) <= 500),
  link_id     uuid references public.marketing_links (id) on delete set null,
  posted_url  text check (posted_url is null or char_length(posted_url) <= 500),
  notes       text check (notes is null or char_length(notes) <= 2000),
  created_by  text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists social_posts_date_idx on public.social_posts (post_date);

do $$
declare t text;
begin
  foreach t in array array['marketing_links', 'promo_codes', 'email_campaigns', 'email_sends', 'review_requests', 'social_posts'] loop
    if t in ('marketing_links', 'promo_codes', 'email_campaigns', 'social_posts') then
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
