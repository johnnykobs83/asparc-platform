-- ASPARC – show an offer code on the website (Dashboard → Marketing → Links & codes → "Show on website").
-- Only codes marked here appear in the website's booking bar; private codes (partners, one club) stay private.
alter table public.promo_codes add column if not exists show_on_site boolean not null default false;
