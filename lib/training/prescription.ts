import { z } from 'zod';
import { EXERCISE_CATEGORIES, type ExerciseCategory } from '../db/types';

/**
 * Exercise prescription for BODYBUILD IQ.
 *
 * Each exercise category uses its own set of fields, so the builder only shows
 * what applies: sets × reps × weight for resistance work, distance, % max speed
 * and recovery for running, work:rest and watts for conditioning, contacts and
 * height for plyometrics, hold time and side for mobility and rehab.
 *
 * Prescribed values are short text so a coach can write "6–10", "30–60", "own
 * choice" or "2:00"; the unit comes from the field. Actual performance is
 * numbers (what the client did), logged per set / rep / round.
 *
 * Plain data and zod only – the dashboard, the Members area and the API share it.
 */

export type FieldKind = 'text' | 'choice';
export interface FieldDef {
  key: string;
  label: string;
  /** Shown after the value ("kg", "s", "m"). */
  unit?: string;
  kind?: FieldKind;
  choices?: readonly string[];
  placeholder?: string;
}

export const PRESCRIPTION_FIELDS = {
  sets: { key: 'sets', label: 'Sets', placeholder: '3' },
  reps: { key: 'reps', label: 'Reps', placeholder: '6–10' },
  weight_kg: { key: 'weight_kg', label: 'Weight', unit: 'kg', placeholder: 'Client sets' },
  pct_1rm: { key: 'pct_1rm', label: '% 1RM', unit: '%', placeholder: '75' },
  tempo: { key: 'tempo', label: 'Tempo', placeholder: '3-1-1-0' },
  rest_s: { key: 'rest_s', label: 'Rest', unit: 's', placeholder: '90' },
  rpe: { key: 'rpe', label: 'RPE', placeholder: '8' },
  rir: { key: 'rir', label: 'Reps in reserve', placeholder: '2' },
  duration_s: { key: 'duration_s', label: 'Duration', unit: 's', placeholder: '30–60' },
  distance_m: { key: 'distance_m', label: 'Distance', unit: 'm', placeholder: '100' },
  target_speed_kmh: { key: 'target_speed_kmh', label: 'Target speed', unit: 'km/h', placeholder: '28' },
  target_pace: { key: 'target_pace', label: 'Target pace', placeholder: '4:30 /km' },
  pct_max_speed: { key: 'pct_max_speed', label: '% max speed', unit: '%', placeholder: '90' },
  recovery_s: { key: 'recovery_s', label: 'Recovery', unit: 's', placeholder: '90' },
  recovery_distance_m: { key: 'recovery_distance_m', label: 'Recovery distance', unit: 'm', placeholder: '100' },
  recovery_method: { key: 'recovery_method', label: 'Recovery method', kind: 'choice', choices: ['Walk', 'Jog', 'Stand', 'Full rest', 'Active'] },
  set_rest_s: { key: 'set_rest_s', label: 'Rest between sets', unit: 's', placeholder: '180' },
  work_s: { key: 'work_s', label: 'Work', unit: 's', placeholder: '20' },
  intensity: { key: 'intensity', label: 'Work intensity', placeholder: 'Hard / RPE 9' },
  rounds: { key: 'rounds', label: 'Rounds', placeholder: '8' },
  target_watts: { key: 'target_watts', label: 'Target watts', unit: 'W', placeholder: '400' },
  contacts: { key: 'contacts', label: 'Contacts', placeholder: '40' },
  height_cm: { key: 'height_cm', label: 'Height', unit: 'cm', placeholder: '50' },
  landing: { key: 'landing', label: 'Landing', placeholder: 'Stick 2 s, quiet feet' },
  hold_s: { key: 'hold_s', label: 'Hold', unit: 's', placeholder: '30' },
  side: { key: 'side', label: 'Side', kind: 'choice', choices: ['Both', 'Each side', 'Left', 'Right'] },
  rom: { key: 'rom', label: 'Range of motion', placeholder: 'Pain-free range' },
  instructions: { key: 'instructions', label: 'Instructions', placeholder: 'Slow and controlled' },
} as const satisfies Record<string, FieldDef>;
export type PrescriptionKey = keyof typeof PRESCRIPTION_FIELDS;

/** The prescription fields each category offers, in the order they're shown. */
export const CATEGORY_FIELDS: Record<ExerciseCategory, PrescriptionKey[]> = {
  resistance: ['sets', 'reps', 'weight_kg', 'pct_1rm', 'tempo', 'rest_s', 'rpe', 'rir', 'duration_s'],
  running: ['reps', 'distance_m', 'duration_s', 'target_speed_kmh', 'target_pace', 'pct_max_speed', 'recovery_s', 'recovery_distance_m', 'recovery_method', 'sets', 'set_rest_s', 'rpe'],
  conditioning: ['rounds', 'work_s', 'recovery_s', 'intensity', 'sets', 'set_rest_s', 'distance_m', 'duration_s', 'target_watts', 'target_pace', 'rpe'],
  plyometric: ['sets', 'reps', 'contacts', 'height_cm', 'distance_m', 'recovery_s', 'landing'],
  mobility_rehab: ['sets', 'reps', 'duration_s', 'hold_s', 'side', 'rom', 'rest_s', 'instructions'],
};

/** What the client records for each set / rep / round. */
export const ACTUAL_FIELDS: Record<ExerciseCategory, { key: string; label: string; unit?: string }[]> = {
  resistance: [
    { key: 'weight_kg', label: 'Weight', unit: 'kg' },
    { key: 'reps', label: 'Reps' },
    { key: 'duration_s', label: 'Time', unit: 's' },
    { key: 'rpe', label: 'RPE' },
  ],
  running: [
    { key: 'distance_m', label: 'Distance', unit: 'm' },
    { key: 'time_s', label: 'Time', unit: 's' },
    { key: 'speed_kmh', label: 'Speed', unit: 'km/h' },
    { key: 'rpe', label: 'RPE' },
  ],
  conditioning: [
    { key: 'duration_s', label: 'Duration', unit: 's' },
    { key: 'distance_m', label: 'Distance', unit: 'm' },
    { key: 'watts', label: 'Watts', unit: 'W' },
    { key: 'rpe', label: 'RPE' },
  ],
  plyometric: [
    { key: 'reps', label: 'Reps' },
    { key: 'contacts', label: 'Contacts' },
    { key: 'height_cm', label: 'Jump height', unit: 'cm' },
    { key: 'distance_m', label: 'Distance', unit: 'm' },
  ],
  mobility_rehab: [
    { key: 'reps', label: 'Reps' },
    { key: 'duration_s', label: 'Time / hold', unit: 's' },
  ],
};

const value = z.string().trim().max(60);
/** A prescription: any of the known fields, as short text. Unknown keys are dropped. */
export const Prescription = z
  .object(Object.fromEntries(Object.keys(PRESCRIPTION_FIELDS).map((k) => [k, value.optional()])) as Record<PrescriptionKey, z.ZodOptional<typeof value>>)
  .strip()
  .transform((p) => Object.fromEntries(Object.entries(p).filter(([, v]) => v !== undefined && v !== '')) as Partial<Record<PrescriptionKey, string>>);
export type Prescription = Partial<Record<PrescriptionKey, string>>;

/** Keep only the fields that belong to the category. */
export function forCategory(category: ExerciseCategory, p: Prescription): Prescription {
  const keep = new Set<string>(CATEGORY_FIELDS[category]);
  return Object.fromEntries(Object.entries(p).filter(([k, v]) => keep.has(k) && v)) as Prescription;
}

const id = z.string().regex(/^[a-z0-9-]{4,40}$/i);
export const BlockItem = z.object({
  id,
  exercise_id: z.string().uuid(),
  prescription: Prescription.default({}),
  notes: z.string().trim().max(1000).optional().nullable(),
});
export type BlockItem = z.infer<typeof BlockItem>;

export const Block = z.object({
  id,
  name: z.string().trim().min(1, 'Name the block').max(80),
  duration_min: z.number().int().min(0).max(300).nullable().optional(),
  instructions: z.string().trim().max(2000).optional().nullable(),
  items: z.array(BlockItem).max(40).default([]),
});
export type Block = z.infer<typeof Block>;
export const Blocks = z.array(Block).max(30);

export const CATEGORY = z.enum(EXERCISE_CATEGORIES);

/* ------------------------------------------------------------------ describing a prescription */

const n = (v: string | undefined) => v?.trim() || '';
const withUnit = (v: string | undefined, unit: string) => {
  const t = n(v);
  if (!t) return '';
  return /[a-z%]/i.test(t) ? t : `${t}${unit === '%' ? '%' : ` ${unit}`}`;
};
const secs = (v: string | undefined) => {
  const t = n(v);
  if (!t) return '';
  if (/[a-z:]/i.test(t)) return t;
  const num = Number(t);
  if (Number.isFinite(num) && num >= 120 && num % 60 === 0) return `${num / 60} min`;
  return `${t} s`;
};

/** "3 × 6–10 · RIR 3 · rest 90 s" / "6 × 100 m @ 90% max speed · 90 s walk · 2 sets, 3 min between". */
export function describePrescription(category: ExerciseCategory, p: Prescription): string {
  const parts: string[] = [];
  if (category === 'resistance' || category === 'plyometric' || category === 'mobility_rehab') {
    const sr = [n(p.sets), n(p.reps) || (p.duration_s ? secs(p.duration_s) : '') || (p.hold_s ? `${secs(p.hold_s)} hold` : '')].filter(Boolean).join(' × ');
    if (sr) parts.push(sr);
    if (category === 'resistance') {
      if (p.weight_kg) parts.push(withUnit(p.weight_kg, 'kg'));
      if (p.pct_1rm) parts.push(`${withUnit(p.pct_1rm, '%')} 1RM`);
      if (p.tempo) parts.push(`tempo ${p.tempo}`);
      if (p.rir) parts.push(`RIR ${p.rir}`);
      if (p.rpe) parts.push(`RPE ${p.rpe}`);
      if (p.rest_s) parts.push(`rest ${secs(p.rest_s)}`);
    }
    if (category === 'plyometric') {
      if (p.contacts) parts.push(`${p.contacts} contacts`);
      if (p.height_cm) parts.push(withUnit(p.height_cm, 'cm'));
      if (p.distance_m) parts.push(withUnit(p.distance_m, 'm'));
      if (p.recovery_s) parts.push(`rest ${secs(p.recovery_s)}`);
    }
    if (category === 'mobility_rehab') {
      if (p.hold_s && n(p.reps)) parts.push(`${secs(p.hold_s)} hold`);
      if (p.side && p.side !== 'Both') parts.push(p.side.toLowerCase());
      if (p.rest_s) parts.push(`rest ${secs(p.rest_s)}`);
    }
  } else if (category === 'running') {
    const effort = [n(p.reps), p.distance_m ? withUnit(p.distance_m, 'm') : secs(p.duration_s)].filter(Boolean).join(' × ');
    const target = p.pct_max_speed ? `${withUnit(p.pct_max_speed, '%')} max speed` : p.target_speed_kmh ? withUnit(p.target_speed_kmh, 'km/h') : p.target_pace ? p.target_pace : '';
    if (effort || target) parts.push([effort, target ? `@ ${target}` : ''].filter(Boolean).join(' '));
    const rec = [secs(p.recovery_s), p.recovery_distance_m ? withUnit(p.recovery_distance_m, 'm') : '', p.recovery_method?.toLowerCase()].filter(Boolean).join(' ');
    if (rec) parts.push(`${rec} recovery`);
    if (p.sets && p.sets !== '1') parts.push(`${p.sets} sets${p.set_rest_s ? `, ${secs(p.set_rest_s)} between` : ''}`);
    if (p.rpe) parts.push(`RPE ${p.rpe}`);
  } else {
    const wr = p.work_s ? `${secs(p.work_s)} work${p.recovery_s ? ` / ${secs(p.recovery_s)} recovery` : ''}` : p.duration_s ? secs(p.duration_s) : '';
    parts.push([n(p.rounds) ? `${p.rounds} rounds` : '', wr].filter(Boolean).join(' × '));
    if (p.intensity) parts.push(p.intensity);
    if (p.distance_m) parts.push(withUnit(p.distance_m, 'm'));
    if (p.target_watts) parts.push(withUnit(p.target_watts, 'W'));
    if (p.target_pace) parts.push(p.target_pace);
    if (p.rpe) parts.push(`RPE ${p.rpe}`);
    if (p.sets && p.sets !== '1') parts.push(`${p.sets} sets${p.set_rest_s ? `, ${secs(p.set_rest_s)} between` : ''}`);
  }
  if (p.instructions) parts.push(p.instructions);
  if (p.landing) parts.push(p.landing);
  return parts.filter(Boolean).join(' · ');
}

/** Short random id for a block or item (stable once created). */
export const newId = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
