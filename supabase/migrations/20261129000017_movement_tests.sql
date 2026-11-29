-- =====================================================================
-- ASPARC platform – Movement Analysis: jump and sprint tests
-- Allows the new test types on movement_analyses. Safe to run more than once.
-- =====================================================================
alter table public.movement_analyses drop constraint if exists movement_analyses_movement_check;
alter table public.movement_analyses add constraint movement_analyses_movement_check
  check (movement in ('squat', 'run', 'land', 'slsq', 'hinge', 'jump', 'djump', 'sprint', 'posture', 'custom'));
