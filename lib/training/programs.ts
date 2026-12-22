import { z } from 'zod';
import { ACADEMY_GROUPS } from '../academy/config';
import { db } from '../db';
import { ACTIVITY_KINDS, MEASUREMENT_FIELDS, type BodyMeasurement, type NutritionTarget, type TrainingAssignment, type TrainingProgram, type TrainingSession } from '../db/types';
import { HttpError } from '../http/respond';
import { addDays, melbourneDate } from '../time/melbourne';
import { ensureStarterLibrary } from './library';
import { Blocks, newId, type Block } from './prescription';
import { cleanBlocks } from './sessions';
import { STARTER_PROGRAMS } from './starter-programs';

/**
 * Training IQ programs: a weekly structure of training days (each a set of blocks from the
 * Block Builder), phases that change the volume and effort over the weeks (e.g. weeks 1–2:
 * two working sets, about 3 reps in reserve), and activity targets (steps, incline walking,
 * mobility). Templates are copied when assigned, so a coach can adjust one client's program
 * without changing the template or anyone else's.
 */

const ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const id = z.string().regex(/^[a-z0-9-]{2,40}$/i);

export const ProgramDay = z.object({
  key: id,
  label: z.string().trim().min(1).max(40),
  title: z.string().trim().max(120).nullable().optional(),
  blocks: Blocks.default([]),
});
export type ProgramDay = z.infer<typeof ProgramDay>;

export const ProgramPhase = z.object({
  id,
  from_week: z.number().int().min(1).max(104),
  to_week: z.number().int().min(1).max(104).nullable(),
  label: z.string().trim().min(1).max(80),
  guidance: z.string().trim().max(1000).nullable().optional(),
  sets: z.string().trim().max(60).nullable().optional(),
  rir: z.string().trim().max(20).nullable().optional(),
});
export type ProgramPhase = z.infer<typeof ProgramPhase>;

export const ActivityTarget = z.object({
  id,
  kind: z.enum(ACTIVITY_KINDS),
  label: z.string().trim().min(1).max(80),
  target: z.string().trim().max(80),
  per: z.enum(['day', 'week']).default('week'),
  optional: z.boolean().default(false),
});
export type ActivityTarget = z.infer<typeof ActivityTarget>;

export const ProgramStructure = z.object({
  days: z.array(ProgramDay).max(7).default([]),
  phases: z.array(ProgramPhase).max(12).default([]),
  activities: z.array(ActivityTarget).max(12).default([]),
});
export type ProgramStructure = z.infer<typeof ProgramStructure>;

export const ProgramInput = z.object({
  name: z.string().trim().min(2, 'Name the program').max(160),
  description: z.string().trim().max(4000).nullable().optional(),
  goals: z.array(z.string().trim().min(1).max(200)).max(12).default([]),
  weeks: z.number().int().min(1).max(104).default(12),
  structure: ProgramStructure.default({ days: [], phases: [], activities: [] }),
});

async function cleanStructure(s: ProgramStructure): Promise<ProgramStructure> {
  const days: ProgramDay[] = [];
  for (const d of s.days) days.push({ ...d, title: d.title || null, blocks: await cleanBlocks(d.blocks) });
  const phases = [...s.phases].sort((a, b) => a.from_week - b.from_week).map((p) => ({ ...p, guidance: p.guidance || null, sets: p.sets || null, rir: p.rir || null }));
  for (const p of phases) if (p.to_week != null && p.to_week < p.from_week) throw new HttpError(422, `Phase "${p.label}" ends before it starts.`);
  return { days, phases, activities: s.activities };
}

/** Add the starter program templates (e.g. PROJECT 43 → 44) if they aren't there yet. */
export async function ensureStarterPrograms(): Promise<void> {
  const repo = db();
  const programs = await repo.list('training_programs', { limit: 2000 });
  const missing = STARTER_PROGRAMS.filter((sp) => !programs.some((p) => p.is_template && p.name === sp.name));
  if (!missing.length) return;
  const bySlug = new Map((await ensureStarterLibrary()).map((e) => [e.slug, e.id]));
  for (const sp of missing) {
    const structure = sp.build((slug) => {
      const v = bySlug.get(slug);
      if (!v) throw new Error(`Starter program uses an unknown exercise: ${slug}`);
      return v;
    });
    await repo.insert('training_programs', { name: sp.name, description: sp.description, goals: sp.goals, weeks: sp.weeks, structure: (await cleanStructure(ProgramStructure.parse(structure))) as unknown as Record<string, unknown>, is_template: true, template_id: null, archived: false, created_by: 'ASPARC starter programs' } as Partial<TrainingProgram> as TrainingProgram);
  }
}

export async function listPrograms() {
  await ensureStarterPrograms();
  const rows = await db().list('training_programs', { limit: 2000 });
  return rows.filter((p) => p.is_template && !p.archived).sort((a, b) => a.name.localeCompare(b.name));
}

export async function getProgram(id: string) {
  return db().get('training_programs', id).catch(() => null);
}

export async function createProgram(raw: unknown, actor: string): Promise<TrainingProgram> {
  const v = ProgramInput.parse(raw);
  return db().insert('training_programs', { name: v.name, description: v.description || null, goals: v.goals, weeks: v.weeks, structure: (await cleanStructure(v.structure)) as unknown as Record<string, unknown>, is_template: true, template_id: null, archived: false, created_by: actor.slice(0, 200) } as Partial<TrainingProgram> as TrainingProgram);
}

export async function updateProgram(id: string, raw: unknown): Promise<TrainingProgram> {
  const v = ProgramInput.partial().extend({ archived: z.boolean().optional() }).parse(raw);
  const p = await getProgram(id);
  if (!p) throw new HttpError(404, 'Program not found');
  const patch: Partial<TrainingProgram> = {};
  if (v.name !== undefined) patch.name = v.name;
  if (v.description !== undefined) patch.description = v.description || null;
  if (v.goals !== undefined) patch.goals = v.goals;
  if (v.weeks !== undefined) patch.weeks = v.weeks;
  if (v.structure !== undefined) patch.structure = (await cleanStructure(v.structure)) as unknown as Record<string, unknown>;
  if (v.archived !== undefined) patch.archived = v.archived;
  return (await db().update('training_programs', id, patch))!;
}

const freshIds = (s: ProgramStructure): ProgramStructure => ({
  ...s,
  days: s.days.map((d) => ({ ...d, blocks: d.blocks.map((b) => ({ ...b, id: newId(), items: b.items.map((i) => ({ ...i, id: newId() })) })) })),
});

export async function duplicateProgram(id: string, actor: string): Promise<TrainingProgram> {
  const p = await getProgram(id);
  if (!p) throw new HttpError(404, 'Program not found');
  return db().insert('training_programs', { name: `${p.name} (copy)`.slice(0, 160), description: p.description, goals: p.goals, weeks: p.weeks, structure: freshIds(ProgramStructure.parse(p.structure)) as unknown as Record<string, unknown>, is_template: true, template_id: null, archived: false, created_by: actor.slice(0, 200) } as Partial<TrainingProgram> as TrainingProgram);
}

/* ------------------------------------------------------------------ assigning */

const Nutrition = z.object({
  calories: z.number().int().min(800).max(8000).nullable().optional(),
  protein_g: z.number().int().min(0).max(600).nullable().optional(),
  carbs_g: z.number().int().min(0).max(1200).nullable().optional(),
  fat_g: z.number().int().min(0).max(400).nullable().optional(),
  notes: z.string().trim().max(1000).nullable().optional(),
});
const Measurements = z.object(Object.fromEntries(MEASUREMENT_FIELDS.map((k) => [k, z.number().positive().max(400).nullable().optional()])) as Record<(typeof MEASUREMENT_FIELDS)[number], z.ZodOptional<z.ZodNullable<z.ZodNumber>>>);

export const AssignInput = z.object({
  /** A program template, or a single session (it becomes a one-week program). */
  program_id: z.string().uuid().optional(),
  session_id: z.string().uuid().optional(),
  target: z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('client'), customer_id: z.string().uuid(), athlete_name: z.string().trim().max(160).nullable().optional() }),
    z.object({ kind: z.literal('group'), group_kind: z.enum(['academy', 'perf_team', 'training_group']), group_ref: z.string().trim().min(1).max(120) }),
  ]),
  start_date: ymd,
  coach: z.string().trim().max(200).nullable().optional(),
  /** The client's starting details, as given (no values are made up). */
  profile: z.record(z.string().max(40), z.union([z.string().max(200), z.number()])).optional(),
  nutrition: Nutrition.optional(),
  measurements: Measurements.optional(),
});

interface Person {
  customer_id: string;
  athlete_name: string | null;
}

/** Who is in a group right now. */
export async function groupMembers(kind: 'academy' | 'perf_team' | 'training_group', ref: string): Promise<Person[]> {
  const repo = db();
  if (kind === 'training_group') {
    const g = await repo.get('training_groups', ref).catch(() => null);
    if (!g) throw new HttpError(404, 'Training group not found');
    return g.customer_ids.map((c) => ({ customer_id: c, athlete_name: null }));
  }
  if (kind === 'perf_team') {
    const athletes = await repo.list('perf_athletes', { eq: { team_id: ref }, limit: 500 });
    return athletes.filter((a) => a.status !== 'inactive').map((a) => ({ customer_id: a.customer_id, athlete_name: null }));
  }
  if (!ACADEMY_GROUPS.some((g) => g.key === ref)) throw new HttpError(404, 'Academy group not found');
  const enrolments = await repo.list('academy_enrolments', { eq: { group_key: ref }, limit: 1000 });
  return enrolments.filter((e) => e.status === 'confirmed' || e.status === 'awaiting_payment').map((e) => ({ customer_id: e.customer_id, athlete_name: e.athlete_name }));
}

export async function assignProgram(raw: unknown, actor: string) {
  const v = AssignInput.parse(raw);
  if (!v.program_id === !v.session_id) throw new HttpError(422, 'Choose a program or a session to assign.');
  const repo = db();

  // The copy this client (or group) trains from.
  let source: { name: string; description: string | null; goals: string[]; weeks: number; structure: ProgramStructure; template_id: string | null };
  if (v.program_id) {
    const p = await getProgram(v.program_id);
    if (!p || p.archived) throw new HttpError(404, 'Program not found');
    source = { name: p.name, description: p.description, goals: p.goals, weeks: p.weeks, structure: freshIds(ProgramStructure.parse(p.structure)), template_id: p.is_template ? p.id : p.template_id };
  } else {
    const s = (await repo.get('training_sessions', v.session_id!).catch(() => null)) as TrainingSession | null;
    if (!s || s.archived) throw new HttpError(404, 'Session not found');
    const blocks = (s.blocks as Block[]).map((b) => ({ ...b, id: newId(), items: b.items.map((i) => ({ ...i, id: newId() })) }));
    source = { name: s.name, description: s.description, goals: [], weeks: 1, structure: { days: [{ key: 'session', label: 'Session', title: s.name, blocks }], phases: [], activities: [] }, template_id: null };
  }

  const people: Person[] = v.target.kind === 'client' ? [{ customer_id: v.target.customer_id, athlete_name: v.target.athlete_name || null }] : await groupMembers(v.target.group_kind, v.target.group_ref);
  if (!people.length) throw new HttpError(422, 'Nobody is in that group yet.');
  for (const person of people) if (!(await repo.get('customers', person.customer_id).catch(() => null))) throw new HttpError(404, 'Client not found');

  const program = await repo.insert('training_programs', { ...source, structure: source.structure as unknown as Record<string, unknown>, is_template: false, archived: false, created_by: actor.slice(0, 200) } as Partial<TrainingProgram> as TrainingProgram);
  const made: TrainingAssignment[] = [];
  for (const person of people) {
    made.push(
      await repo.insert('training_assignments', {
        program_id: program.id,
        customer_id: person.customer_id,
        athlete_name: person.athlete_name,
        group_kind: v.target.kind === 'group' ? v.target.group_kind : null,
        group_ref: v.target.kind === 'group' ? v.target.group_ref : null,
        start_date: v.start_date,
        status: 'active',
        coach: v.coach || actor.slice(0, 200),
        profile: v.profile ?? {},
        created_by: actor.slice(0, 200),
      } as Partial<TrainingAssignment> as TrainingAssignment),
    );
    if (v.nutrition && Object.values(v.nutrition).some((x) => x != null && x !== '')) await setNutrition(person.customer_id, { ...v.nutrition, effective_from: v.start_date }, actor);
  }
  if (v.measurements && v.target.kind === 'client' && Object.values(v.measurements).some((x) => x != null)) await addMeasurement(v.target.customer_id, { ...v.measurements, measured_on: v.start_date }, actor);
  return { program, assignments: made };
}

/* ------------------------------------------------------------------ progress helpers */

/** Which program week a date falls in (1-based; 0 before it starts). */
export function weekOf(startDate: string, onDate = melbourneDate()): number {
  if (onDate < startDate) return 0;
  const days = Math.round((Date.parse(`${onDate}T00:00:00Z`) - Date.parse(`${startDate}T00:00:00Z`)) / 86400_000);
  return Math.floor(days / 7) + 1;
}

export function phaseFor(structure: ProgramStructure, week: number): ProgramPhase | null {
  return structure.phases.find((p) => week >= p.from_week && (p.to_week == null || week <= p.to_week)) ?? null;
}

/** The weekday key for a date (mon … sun). */
export const dayKeyOf = (d: string) => ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'][new Date(`${d}T00:00:00Z`).getUTCDay()];

/* ------------------------------------------------------------------ nutrition + measurements */

export const NutritionInput = Nutrition.extend({ effective_from: ymd });

/** New targets from a date (history is kept). Only an authorised coach or admin – checked by the route. */
export async function setNutrition(customerId: string, raw: unknown, actor: string): Promise<NutritionTarget> {
  const v = NutritionInput.parse(raw);
  if (!(await db().get('customers', customerId).catch(() => null))) throw new HttpError(404, 'Client not found');
  return db().insert('nutrition_targets', { customer_id: customerId, effective_from: v.effective_from, calories: v.calories ?? null, protein_g: v.protein_g ?? null, carbs_g: v.carbs_g ?? null, fat_g: v.fat_g ?? null, notes: v.notes || null, set_by: actor.slice(0, 200) } as Partial<NutritionTarget> as NutritionTarget);
}

export async function currentNutrition(customerId: string, onDate = melbourneDate()): Promise<NutritionTarget | null> {
  const rows = await db().list('nutrition_targets', { eq: { customer_id: customerId }, limit: 200 });
  return rows.filter((r) => r.effective_from <= onDate).sort((a, b) => b.effective_from.localeCompare(a.effective_from) || b.created_at.localeCompare(a.created_at))[0] ?? null;
}

export const MeasurementInput = Measurements.extend({ measured_on: ymd, notes: z.string().trim().max(1000).nullable().optional() });

/** Only the measurements actually taken are stored – blanks stay blank. */
export async function addMeasurement(customerId: string, raw: unknown, actor: string): Promise<BodyMeasurement> {
  const v = MeasurementInput.parse(raw);
  if (v.measured_on > addDays(melbourneDate(), 1)) throw new HttpError(422, 'Measurements can’t be dated in the future');
  const values = Object.fromEntries(MEASUREMENT_FIELDS.map((k) => [k, v[k] ?? null]));
  if (!Object.values(values).some((x) => x != null)) throw new HttpError(422, 'Enter at least one measurement.');
  return db().insert('body_measurements', { customer_id: customerId, measured_on: v.measured_on, ...values, notes: v.notes || null, recorded_by: actor.slice(0, 200) } as Partial<BodyMeasurement> as BodyMeasurement);
}

export async function listMeasurements(customerId: string) {
  const rows = await db().list('body_measurements', { eq: { customer_id: customerId }, limit: 500 });
  return rows.sort((a, b) => b.measured_on.localeCompare(a.measured_on) || b.created_at.localeCompare(a.created_at));
}
