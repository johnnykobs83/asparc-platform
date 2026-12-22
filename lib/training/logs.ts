import { z } from 'zod';
import { ACTIVITY_KINDS, EXERCISE_CATEGORIES, type ExerciseCategory } from '../db/types';
import { ACTUAL_FIELDS, describePrescription, Prescription } from './prescription';

/**
 * Logged training (Training IQ): what the client actually did, stored beside a snapshot of
 * what was prescribed, so coaches see prescribed vs actual even if the program changes later.
 * Plain data and zod only – shared by the Members area, the API and the dashboard.
 */

const num = (max: number) => z.number().min(0).max(max).nullable().optional();
/** One set / rep / round. Which fields apply depends on the exercise type (ACTUAL_FIELDS). */
export const ActualRow = z
  .object({
    weight_kg: num(1000),
    reps: num(1000),
    duration_s: num(86400),
    rpe: num(10),
    distance_m: num(100000),
    time_s: num(86400),
    speed_kmh: num(60),
    watts: num(3000),
    contacts: num(2000),
    height_cm: num(300),
  })
  .strip();
export type ActualRow = z.infer<typeof ActualRow>;

export const LogEntry = z.object({
  item_id: z.string().max(40),
  exercise_id: z.string().uuid(),
  name: z.string().max(160),
  category: z.enum(EXERCISE_CATEGORIES),
  block: z.string().max(80).nullable().optional(),
  prescription: Prescription.default({}),
  rows: z.array(ActualRow).max(30).default([]),
  done: z.boolean().default(true),
  notes: z.string().trim().max(500).nullable().optional(),
});
export type LogEntry = z.infer<typeof LogEntry>;

export const WorkoutInput = z.object({
  assignment_id: z.string().uuid(),
  day_key: z.string().max(40),
  performed_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  entries: z.array(LogEntry).max(60),
  session_rpe: z.number().min(0).max(10).nullable().optional(),
  duration_min: z.number().int().min(0).max(600).nullable().optional(),
  notes: z.string().trim().max(2000).nullable().optional(),
});

export const ActivityInput = z.object({
  performed_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  kind: z.enum(ACTIVITY_KINDS),
  steps: z.number().int().min(0).max(200000).nullable().optional(),
  duration_min: z.number().int().min(0).max(1440).nullable().optional(),
  distance_m: z.number().int().min(0).max(500000).nullable().optional(),
  incline_pct: z.number().min(0).max(40).nullable().optional(),
  rpe: z.number().min(0).max(10).nullable().optional(),
  notes: z.string().trim().max(1000).nullable().optional(),
});

const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1).replace(/\.0$/, ''));
const mmss = (s: number) => (s >= 60 ? `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}` : `${fmt(s)} s`);

/** "60 kg × 10, 60 × 9, 57.5 × 10" / "100 m in 14.2 s, 100 m in 14.6 s" / "8 rounds · 412 W". */
export function describeActual(category: ExerciseCategory, rows: ActualRow[]): string {
  const filled = rows.filter((r) => Object.values(r).some((v) => v != null));
  if (!filled.length) return '';
  if (category === 'resistance') {
    const parts = filled.map((r) => [r.weight_kg != null ? `${fmt(r.weight_kg)} kg` : '', r.reps != null ? `× ${fmt(r.reps)}` : r.duration_s != null ? `${mmss(r.duration_s)}` : ''].filter(Boolean).join(' '));
    const rpes = filled.map((r) => r.rpe).filter((x): x is number => x != null);
    return `${parts.join(', ')}${rpes.length ? ` · RPE ${fmt(Math.max(...rpes))}` : ''}`;
  }
  if (category === 'running') return filled.map((r) => [r.distance_m != null ? `${fmt(r.distance_m)} m` : '', r.time_s != null ? `in ${mmss(r.time_s)}` : '', r.speed_kmh != null ? `${fmt(r.speed_kmh)} km/h` : ''].filter(Boolean).join(' ')).join(', ');
  if (category === 'conditioning') {
    const watts = filled.map((r) => r.watts).filter((x): x is number => x != null);
    const dist = filled.reduce((t, r) => t + (r.distance_m ?? 0), 0);
    return [`${filled.length} round${filled.length === 1 ? '' : 's'}`, dist ? `${fmt(dist)} m` : '', watts.length ? `avg ${fmt(watts.reduce((a, b) => a + b, 0) / watts.length)} W` : ''].filter(Boolean).join(' · ');
  }
  if (category === 'plyometric') {
    const contacts = filled.reduce((t, r) => t + (r.contacts ?? r.reps ?? 0), 0);
    const best = Math.max(0, ...filled.map((r) => r.height_cm ?? 0));
    return [`${filled.length} set${filled.length === 1 ? '' : 's'}`, contacts ? `${contacts} contacts` : '', best ? `best ${fmt(best)} cm` : ''].filter(Boolean).join(' · ');
  }
  return filled.map((r) => (r.reps != null ? `× ${fmt(r.reps)}` : r.duration_s != null ? mmss(r.duration_s) : '')).filter(Boolean).join(', ');
}

export const describePrescribed = (e: Pick<LogEntry, 'category' | 'prescription'>) => describePrescription(e.category, e.prescription as Prescription);

/** Top set (heaviest weight; most reps at that weight) – for progress charts. */
export function topSet(rows: ActualRow[]): { weight_kg: number; reps: number | null } | null {
  const w = rows.filter((r) => r.weight_kg != null);
  if (!w.length) return null;
  const best = w.reduce((a, b) => ((b.weight_kg ?? 0) > (a.weight_kg ?? 0) || ((b.weight_kg ?? 0) === (a.weight_kg ?? 0) && (b.reps ?? 0) > (a.reps ?? 0)) ? b : a));
  return { weight_kg: best.weight_kg!, reps: best.reps ?? null };
}

export { ACTUAL_FIELDS };
