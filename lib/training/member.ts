import { readCookie } from '../auth/session';
import { db } from '../db';
import type { ActivityLog, BodyMeasurement, Exercise, Member, NutritionTarget, WorkoutLog } from '../db/types';
import { HttpError } from '../http/respond';
import { memberFromCookie } from '../members/service';
import { MEMBER_COOKIE } from '../members/session';
import { signedUrl } from '../storage/files';
import { addDays, melbourneDate } from '../time/melbourne';
import { ActivityInput, describeActual, WorkoutInput, type LogEntry } from './logs';
import { describePrescription, type Prescription } from './prescription';
import { addMeasurement, currentNutrition, dayKeyOf, listMeasurements, phaseFor, ProgramStructure, weekOf, type ActivityTarget, type ProgramPhase } from './programs';

/**
 * Training IQ in the Members area: a client sees only the programs assigned to their own
 * client record, logs what they actually did, and records activity and measurements.
 * Access needs a member login linked to the client record with Training switched on.
 */

export async function trainingMember(req: Request): Promise<Member & { customer_id: string }> {
  const m = await memberFromCookie(readCookie(req, MEMBER_COOKIE));
  if (!m) throw new HttpError(401, 'Please sign in again.');
  if (!m.access_training || !m.customer_id) throw new HttpError(403, 'Your account doesn’t include Training IQ yet. Ask your ASPARC coach to switch it on.');
  return m as Member & { customer_id: string };
}

export interface ClientExercise {
  id: string;
  name: string;
  category: Exercise['category'];
  illustration: string | null;
  primary_muscle: string | null;
  equipment: string[];
  description: string | null;
  instructions: string[];
  cues: string[];
  media: { kind: 'image' | 'video'; url: string; stage: string | null }[];
}
export interface ClientItem {
  id: string;
  exercise: ClientExercise;
  prescription: Prescription;
  rx: string;
  notes: string | null;
  last: { date: string; text: string; rows: LogEntry['rows'] } | null;
}
export interface ClientDay {
  key: string;
  label: string;
  title: string | null;
  blocks: { id: string; name: string; duration_min: number | null; instructions: string | null; items: ClientItem[] }[];
}
export interface ClientProgram {
  assignment_id: string;
  name: string;
  description: string | null;
  goals: string[];
  weeks: number;
  week: number;
  start_date: string;
  status: string;
  phase: ProgramPhase | null;
  days: ClientDay[];
  activities: ActivityTarget[];
}
export interface ClientTraining {
  first_name: string;
  today: string;
  today_key: string;
  programs: ClientProgram[];
  nutrition: NutritionTarget | null;
  logs: WorkoutLog[];
  activities: ActivityLog[];
  measurements: BodyMeasurement[];
}

async function clientExercise(e: Exercise): Promise<ClientExercise> {
  const media = await Promise.all((e.media ?? []).map(async (m) => ({ kind: m.kind, stage: m.stage, url: await signedUrl(m.path, 6 * 3600).catch(() => '') })));
  return { id: e.id, name: e.name, category: e.category, illustration: e.illustration, primary_muscle: e.primary_muscle, equipment: e.equipment, description: e.description, instructions: e.instructions, cues: e.cues, media: media.filter((m) => m.url) };
}

export async function memberTraining(m: Member & { customer_id: string }): Promise<ClientTraining> {
  const repo = db();
  const today = melbourneDate();
  const assignments = (await repo.list('training_assignments', { eq: { customer_id: m.customer_id }, limit: 50 })).filter((a) => a.status === 'active' || a.status === 'paused').sort((a, b) => b.start_date.localeCompare(a.start_date));
  const logs = (await repo.list('workout_logs', { eq: { customer_id: m.customer_id }, limit: 2000 })).sort((a, b) => b.performed_on.localeCompare(a.performed_on) || b.created_at.localeCompare(a.created_at));
  const exCache = new Map<string, ClientExercise | null>();
  const getEx = async (id: string) => {
    if (!exCache.has(id)) {
      const e = await repo.get('exercises', id).catch(() => null);
      exCache.set(id, e ? await clientExercise(e) : null);
    }
    return exCache.get(id)!;
  };
  // The most recent time each exercise was logged (any program) – "last time: 60 kg × 10".
  const lastByExercise = new Map<string, { date: string; text: string; rows: LogEntry['rows'] }>();
  for (const l of logs)
    for (const e of l.entries as LogEntry[])
      if (e.done && e.rows.length && !lastByExercise.has(e.exercise_id)) lastByExercise.set(e.exercise_id, { date: l.performed_on, text: describeActual(e.category, e.rows), rows: e.rows });

  const programs: ClientProgram[] = [];
  for (const a of assignments) {
    const p = await repo.get('training_programs', a.program_id).catch(() => null);
    if (!p) continue;
    const s = ProgramStructure.parse(p.structure ?? {});
    const week = weekOf(a.start_date, today);
    const days: ClientDay[] = [];
    for (const d of s.days) {
      const blocks: ClientDay['blocks'] = [];
      for (const b of d.blocks) {
        const items: ClientItem[] = [];
        for (const i of b.items) {
          const e = await getEx(i.exercise_id);
          if (!e) continue;
          items.push({ id: i.id, exercise: e, prescription: i.prescription as Prescription, rx: describePrescription(e.category, i.prescription as Prescription), notes: i.notes ?? null, last: lastByExercise.get(e.id) ?? null });
        }
        blocks.push({ id: b.id, name: b.name, duration_min: b.duration_min ?? null, instructions: b.instructions ?? null, items });
      }
      days.push({ key: d.key, label: d.label, title: d.title ?? null, blocks });
    }
    programs.push({ assignment_id: a.id, name: p.name, description: p.description, goals: p.goals, weeks: p.weeks, week: Math.min(week, p.weeks), start_date: a.start_date, status: a.status, phase: phaseFor(s, Math.max(1, week)), days, activities: s.activities });
  }

  return {
    first_name: m.full_name.split(/\s+/)[0],
    today,
    today_key: dayKeyOf(today),
    programs,
    nutrition: await currentNutrition(m.customer_id, today),
    logs: logs.slice(0, 60),
    activities: (await repo.list('activity_logs', { eq: { customer_id: m.customer_id }, limit: 500 })).sort((a, b) => b.performed_on.localeCompare(a.performed_on)).slice(0, 60),
    measurements: await listMeasurements(m.customer_id),
  };
}

/**
 * Save a session. What was prescribed is taken from the program on the server (never from
 * the browser), so the coach's prescribed-vs-actual view can be trusted. Logging the same
 * day again on the same date updates that log.
 */
export async function logWorkout(m: Member & { customer_id: string }, raw: unknown): Promise<WorkoutLog> {
  const v = WorkoutInput.parse(raw);
  const repo = db();
  const a = await repo.get('training_assignments', v.assignment_id).catch(() => null);
  if (!a || a.customer_id !== m.customer_id) throw new HttpError(404, 'Program not found');
  if (a.status === 'cancelled' || a.status === 'completed') throw new HttpError(409, 'This program has finished. Ask your coach for your next one.');
  if (v.performed_on > addDays(melbourneDate(), 1)) throw new HttpError(422, 'You can’t log a session in the future.');
  if (v.performed_on < a.start_date) throw new HttpError(422, 'That date is before your program starts.');
  const p = await repo.get('training_programs', a.program_id);
  const s = ProgramStructure.parse(p?.structure ?? {});
  const day = s.days.find((d) => d.key === v.day_key);
  if (!day) throw new HttpError(422, 'That training day is not in your program.');
  const sent = new Map(v.entries.map((e) => [e.item_id, e]));
  const entries: LogEntry[] = [];
  for (const b of day.blocks)
    for (const i of b.items) {
      const e = await repo.get('exercises', i.exercise_id).catch(() => null);
      if (!e) continue;
      const got = sent.get(i.id);
      entries.push({ item_id: i.id, exercise_id: e.id, name: e.name, category: e.category, block: b.name, prescription: i.prescription as Prescription, rows: got?.rows ?? [], done: got ? got.done : false, notes: got?.notes || null });
    }
  const fields = {
    assignment_id: a.id,
    customer_id: m.customer_id,
    day_key: day.key,
    week: Math.max(1, weekOf(a.start_date, v.performed_on)),
    performed_on: v.performed_on,
    title: `${day.label}${day.title ? ` – ${day.title}` : ''}`.slice(0, 160),
    entries: entries as unknown[],
    session_rpe: v.session_rpe ?? null,
    duration_min: v.duration_min ?? null,
    notes: v.notes || null,
    logged_by: `member:${m.email}`.slice(0, 200),
  };
  const existing = (await repo.list('workout_logs', { eq: { assignment_id: a.id, performed_on: v.performed_on }, limit: 20 })).find((l) => l.day_key === day.key);
  if (existing) return (await repo.update('workout_logs', existing.id, fields))!;
  return repo.insert('workout_logs', fields as Partial<WorkoutLog> as WorkoutLog);
}

export async function deleteWorkout(m: Member & { customer_id: string }, id: string) {
  const l = await db().get('workout_logs', id).catch(() => null);
  if (!l || l.customer_id !== m.customer_id) throw new HttpError(404, 'Session not found');
  await db().remove('workout_logs', id);
}

export async function logActivity(m: Member & { customer_id: string }, raw: unknown): Promise<ActivityLog> {
  const v = ActivityInput.parse(raw);
  if (v.performed_on > addDays(melbourneDate(), 1)) throw new HttpError(422, 'You can’t log activity in the future.');
  if (![v.steps, v.duration_min, v.distance_m].some((x) => x != null)) throw new HttpError(422, 'Enter steps, minutes or distance.');
  const a = (await db().list('training_assignments', { eq: { customer_id: m.customer_id, status: 'active' }, limit: 5 }))[0];
  return db().insert('activity_logs', { customer_id: m.customer_id, assignment_id: a?.id ?? null, performed_on: v.performed_on, kind: v.kind, steps: v.steps ?? null, duration_min: v.duration_min ?? null, distance_m: v.distance_m ?? null, incline_pct: v.incline_pct ?? null, rpe: v.rpe ?? null, notes: v.notes || null, logged_by: `member:${m.email}`.slice(0, 200) } as Partial<ActivityLog> as ActivityLog);
}

export async function memberMeasurement(m: Member & { customer_id: string }, raw: unknown) {
  return addMeasurement(m.customer_id, raw, `member:${m.email}`);
}
