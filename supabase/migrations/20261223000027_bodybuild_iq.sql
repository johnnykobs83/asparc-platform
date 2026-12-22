-- =====================================================================
-- ASPARC platform – BODYBUILD IQ (training module)
--
-- Exercise library, Training Block Builder sessions, programs and who
-- they are assigned to, workout and activity logs (prescribed vs actual),
-- nutrition targets, body measurements and training groups. Client logins
-- (members) are linked to their client record so a client sees only their
-- own program in the Members area.
--
-- Everything is admin-only through RLS, like every other table; clients
-- reach their own data through the Members area after the member sign-in
-- check on the server. Safe to run more than once.
-- =====================================================================

-- ------------------------------------------------------------- exercises
create table if not exists public.exercises (
  id                 uuid primary key default gen_random_uuid(),
  slug               text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{1,80}$'),
  name               text not null check (char_length(name) between 2 and 120),
  category           text not null check (category in ('resistance', 'running', 'conditioning', 'plyometric', 'mobility_rehab')),
  subtype            text check (subtype is null or char_length(subtype) <= 60),
  primary_muscle     text check (primary_muscle is null or char_length(primary_muscle) <= 60),
  secondary_muscles  text[] not null default '{}',
  equipment          text[] not null default '{}',
  description        text check (description is null or char_length(description) <= 1000),
  instructions       text[] not null default '{}',
  cues               text[] not null default '{}',
  -- The default prescription when the exercise is added to a session (fields depend on the category).
  defaults           jsonb not null default '{}'::jsonb,
  -- Uploaded images and videos: [{ kind: 'image'|'video', path, stage: 'start'|'mid'|'finish'|null, caption }]
  media              jsonb not null default '[]'::jsonb,
  -- Built-in original ASPARC illustration (drawn by the app), when there is one.
  illustration       text check (illustration is null or char_length(illustration) <= 80),
  is_custom          boolean not null default false,
  archived           boolean not null default false,
  created_by         text,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
create index if not exists exercises_category_idx on public.exercises (category, name) where not archived;

-- ------------------------------------------------------- training groups
create table if not exists public.training_groups (
  id            uuid primary key default gen_random_uuid(),
  name          text not null check (char_length(name) between 2 and 120),
  description   text check (description is null or char_length(description) <= 500),
  customer_ids  uuid[] not null default '{}',
  archived      boolean not null default false,
  created_by    text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

-- --------------------------------------------- sessions (Block Builder)
create table if not exists public.training_sessions (
  id            uuid primary key default gen_random_uuid(),
  name          text not null check (char_length(name) between 2 and 160),
  description   text check (description is null or char_length(description) <= 2000),
  -- [{ id, name, duration_min, instructions, items: [{ id, exercise_id, order, prescription, notes }] }]
  blocks        jsonb not null default '[]'::jsonb,
  is_template   boolean not null default true,
  archived      boolean not null default false,
  created_by    text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

-- -------------------------------------------------------------- programs
create table if not exists public.training_programs (
  id            uuid primary key default gen_random_uuid(),
  name          text not null check (char_length(name) between 2 and 160),
  description   text check (description is null or char_length(description) <= 4000),
  goals         text[] not null default '{}',
  weeks         integer not null default 12 check (weeks between 1 and 104),
  -- { days: [{ key, label, title, blocks }], phases: [{ from_week, to_week, label, guidance, sets, rir }], activities: [...] }
  structure     jsonb not null default '{}'::jsonb,
  is_template   boolean not null default true,
  -- The template this copy was made from (an assigned program is a copy the coach can adjust).
  template_id   uuid references public.training_programs (id) on delete set null,
  archived      boolean not null default false,
  created_by    text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

-- ------------------------------------------------------------ assignments
create table if not exists public.training_assignments (
  id            uuid primary key default gen_random_uuid(),
  program_id    uuid not null references public.training_programs (id) on delete cascade,
  customer_id   uuid not null references public.customers (id) on delete cascade,
  -- For an Academy player the client record is the parent; the athlete is named here.
  athlete_name  text check (athlete_name is null or char_length(athlete_name) <= 160),
  -- Set when it came from assigning to a group.
  group_kind    text check (group_kind is null or group_kind in ('academy', 'perf_team', 'training_group')),
  group_ref     text check (group_ref is null or char_length(group_ref) <= 120),
  start_date    date not null,
  status        text not null default 'active' check (status in ('active', 'paused', 'completed', 'cancelled')),
  coach         text,
  -- The client's starting details as given (age, height, availability, facility, experience, objective).
  profile       jsonb not null default '{}'::jsonb,
  created_by    text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index if not exists training_assignments_customer_idx on public.training_assignments (customer_id, status);
create index if not exists training_assignments_program_idx on public.training_assignments (program_id);

-- ------------------------------------------------------------ workout logs
create table if not exists public.workout_logs (
  id             uuid primary key default gen_random_uuid(),
  assignment_id  uuid references public.training_assignments (id) on delete cascade,
  customer_id    uuid not null references public.customers (id) on delete cascade,
  day_key        text check (day_key is null or char_length(day_key) <= 40),
  week           integer check (week is null or week between 1 and 104),
  performed_on   date not null,
  title          text check (title is null or char_length(title) <= 160),
  -- [{ item_id, exercise_id, name, category, prescription, actual: { sets: [...] } | {...}, rpe, notes }]
  entries        jsonb not null default '[]'::jsonb,
  session_rpe    numeric(3,1) check (session_rpe is null or session_rpe between 0 and 10),
  duration_min   integer check (duration_min is null or duration_min between 0 and 600),
  notes          text check (notes is null or char_length(notes) <= 2000),
  logged_by      text,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index if not exists workout_logs_customer_idx on public.workout_logs (customer_id, performed_on desc);

-- ----------------------------------------------------------- activity logs
create table if not exists public.activity_logs (
  id             uuid primary key default gen_random_uuid(),
  customer_id    uuid not null references public.customers (id) on delete cascade,
  assignment_id  uuid references public.training_assignments (id) on delete set null,
  performed_on   date not null,
  kind           text not null check (kind in ('steps', 'treadmill', 'rowing', 'bike', 'walk', 'mobility', 'other')),
  steps          integer check (steps is null or steps between 0 and 200000),
  duration_min   integer check (duration_min is null or duration_min between 0 and 1440),
  distance_m     integer check (distance_m is null or distance_m between 0 and 500000),
  incline_pct    numeric(4,1) check (incline_pct is null or incline_pct between 0 and 40),
  rpe            numeric(3,1) check (rpe is null or rpe between 0 and 10),
  notes          text check (notes is null or char_length(notes) <= 1000),
  logged_by      text,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index if not exists activity_logs_customer_idx on public.activity_logs (customer_id, performed_on desc);

-- ------------------------------------------------------- nutrition targets
create table if not exists public.nutrition_targets (
  id              uuid primary key default gen_random_uuid(),
  customer_id     uuid not null references public.customers (id) on delete cascade,
  effective_from  date not null,
  calories        integer check (calories is null or calories between 800 and 8000),
  protein_g       integer check (protein_g is null or protein_g between 0 and 600),
  carbs_g         integer check (carbs_g is null or carbs_g between 0 and 1200),
  fat_g           integer check (fat_g is null or fat_g between 0 and 400),
  notes           text check (notes is null or char_length(notes) <= 1000),
  set_by          text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index if not exists nutrition_targets_customer_idx on public.nutrition_targets (customer_id, effective_from desc);

-- ------------------------------------------------------- body measurements
create table if not exists public.body_measurements (
  id              uuid primary key default gen_random_uuid(),
  customer_id     uuid not null references public.customers (id) on delete cascade,
  measured_on     date not null,
  weight_kg       numeric(5,1) check (weight_kg is null or weight_kg between 20 and 350),
  height_cm       numeric(5,1) check (height_cm is null or height_cm between 80 and 250),
  chest_cm        numeric(5,1) check (chest_cm is null or chest_cm between 30 and 250),
  waist_cm        numeric(5,1) check (waist_cm is null or waist_cm between 30 and 250),
  shoulders_cm    numeric(5,1) check (shoulders_cm is null or shoulders_cm between 30 and 250),
  arm_left_cm     numeric(4,1) check (arm_left_cm is null or arm_left_cm between 10 and 100),
  arm_right_cm    numeric(4,1) check (arm_right_cm is null or arm_right_cm between 10 and 100),
  thigh_left_cm   numeric(4,1) check (thigh_left_cm is null or thigh_left_cm between 20 and 150),
  thigh_right_cm  numeric(4,1) check (thigh_right_cm is null or thigh_right_cm between 20 and 150),
  body_fat_pct    numeric(4,1) check (body_fat_pct is null or body_fat_pct between 2 and 70),
  notes           text check (notes is null or char_length(notes) <= 1000),
  recorded_by     text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index if not exists body_measurements_customer_idx on public.body_measurements (customer_id, measured_on desc);

-- ------------------------------------------- members ↔ client records
alter table public.members add column if not exists customer_id uuid references public.customers (id) on delete set null;
alter table public.members add column if not exists access_training boolean not null default false;
create index if not exists members_customer_idx on public.members (customer_id);

-- ------------------------------------------------- triggers + RLS (admin only)
do $$
declare t text;
begin
  foreach t in array array['exercises', 'training_groups', 'training_sessions', 'training_programs', 'training_assignments', 'workout_logs', 'activity_logs', 'nutrition_targets', 'body_measurements']
  loop
    execute format('drop trigger if exists %I on public.%I', t || '_set_updated_at', t);
    execute format('create trigger %I before update on public.%I for each row execute function public.set_updated_at()', t || '_set_updated_at', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('drop policy if exists %I on public.%I', t || '_admin_read', t);
    execute format('create policy %I on public.%I for select to authenticated using (public.is_admin())', t || '_admin_read', t);
    execute format('drop policy if exists %I on public.%I', t || '_admin_write', t);
    execute format('create policy %I on public.%I for all to authenticated using (public.is_admin()) with check (public.is_admin())', t || '_admin_write', t);
  end loop;
end $$;

notify pgrst, 'reload schema';
