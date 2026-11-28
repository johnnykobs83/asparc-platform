-- =====================================================================
-- ASPARC platform – Members area: Biomechanics Lab access
--
-- Adds a per-member switch for the Biomechanics Lab page and its social
-- media videos, alongside access_hub / access_warmup / access_downloads.
-- Safe to run more than once.
-- =====================================================================
alter table public.members add column if not exists access_biomech boolean not null default true;
