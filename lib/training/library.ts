import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import { db } from '../db';
import type { Exercise, ExerciseMedia } from '../db/types';
import { HttpError } from '../http/respond';
import { removeStored, signedUrl, uploadUrl } from '../storage/files';
import { CATEGORY, forCategory, Prescription } from './prescription';
import { STARTER_EXERCISES } from './seed';

/**
 * The organisation's exercise library (BODYBUILD IQ).
 *
 * Starts with ASPARC's starter library (lib/training/seed.ts); coaches add their own
 * exercises, upload photos and videos, and edit any entry. Built-in exercises are
 * archived rather than deleted so programs that use them keep working.
 */

export const isMissingTrainingTable = (e: unknown) => /exercises|training_|workout_logs|activity_logs|nutrition_targets|body_measurements/.test(String(e)) && /PGRST205|42P01|does not exist|schema cache/i.test(String(e));
export const NOT_READY = 'BODYBUILD IQ needs one database update first. Ask Claude to apply the BODYBUILD IQ migration.';

/** Add any starter exercise the library doesn't have yet (by slug). Archived ones stay archived. Returns the library. */
export async function ensureStarterLibrary(): Promise<Exercise[]> {
  const repo = db();
  const rows = await repo.list('exercises', { limit: 5000 });
  const have = new Set(rows.map((e) => e.slug));
  const missing = STARTER_EXERCISES.filter((s) => !have.has(s.slug));
  for (const s of missing) {
    rows.push(await repo.insert('exercises', { ...s, defaults: forCategory(s.category, s.defaults), illustration: s.slug, is_custom: false, created_by: 'ASPARC starter library' } as Partial<Exercise> as Exercise));
  }
  return rows;
}

export interface ExerciseView extends Exercise {
  media_urls: (ExerciseMedia & { url: string | null })[];
}

async function withUrls(e: Exercise): Promise<ExerciseView> {
  const media_urls = await Promise.all((e.media ?? []).map(async (m) => ({ ...m, url: await signedUrl(m.path, 3600).catch(() => null) })));
  return { ...e, media_urls };
}

export async function listExercises(opts: { includeArchived?: boolean } = {}): Promise<ExerciseView[]> {
  const rows = await ensureStarterLibrary();
  const list = rows.filter((e) => opts.includeArchived || !e.archived).sort((a, b) => a.name.localeCompare(b.name));
  return Promise.all(list.map(withUrls));
}

export async function getExercise(id: string): Promise<ExerciseView | null> {
  const e = await db().get('exercises', id).catch(() => null);
  return e ? withUrls(e) : null;
}

const list = (max: number, len = 300) => z.array(z.string().trim().min(1).max(len)).max(max).default([]);
export const ExerciseInput = z.object({
  name: z.string().trim().min(2, 'Name the exercise').max(120),
  category: CATEGORY,
  subtype: z.string().trim().max(60).nullable().optional(),
  primary_muscle: z.string().trim().max(60).nullable().optional(),
  secondary_muscles: list(10, 60),
  equipment: list(10, 60),
  description: z.string().trim().max(1000).nullable().optional(),
  instructions: list(12),
  cues: list(10),
  defaults: Prescription.default({}),
});
export const ExercisePatch = ExerciseInput.partial().extend({
  archived: z.boolean().optional(),
  media: z
    .array(z.object({ kind: z.enum(['image', 'video']), path: z.string().regex(/^training\/exercises\/[0-9a-f-]{36}\/[a-z0-9._-]{1,80}$/), stage: z.enum(['start', 'mid', 'finish']).nullable().default(null), caption: z.string().trim().max(120).nullable().default(null) }))
    .max(8)
    .optional(),
});

const slugify = (name: string) =>
  name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || 'exercise';

export async function createExercise(raw: unknown, actor: string): Promise<ExerciseView> {
  const v = ExerciseInput.parse(raw);
  const repo = db();
  await ensureStarterLibrary();
  const base = slugify(v.name);
  let slug = base;
  for (let i = 2; await repo.findOne('exercises', { slug }); i++) slug = `${base}-${i}`;
  const e = await repo.insert('exercises', {
    ...v,
    slug,
    subtype: v.subtype || null,
    primary_muscle: v.primary_muscle || null,
    description: v.description || null,
    defaults: forCategory(v.category, v.defaults),
    media: [],
    illustration: null,
    is_custom: true,
    archived: false,
    created_by: actor.slice(0, 200),
  } as Partial<Exercise> as Exercise);
  return withUrls(e);
}

export async function updateExercise(id: string, raw: unknown, opts: { actor: string; canManage: boolean }): Promise<ExerciseView> {
  const v = ExercisePatch.parse(raw);
  const repo = db();
  const e = await repo.get('exercises', id).catch(() => null);
  if (!e) throw new HttpError(404, 'Exercise not found');
  // Archiving a shared library exercise is for owners/managers; a coach can archive their own.
  if (v.archived !== undefined && v.archived !== e.archived && !opts.canManage && e.created_by !== opts.actor) throw new HttpError(403, 'Only an owner or manager can archive library exercises.');
  const category = v.category ?? e.category;
  const patch: Partial<Exercise> = { ...v } as Partial<Exercise>;
  if (v.defaults || v.category) patch.defaults = forCategory(category, (v.defaults ?? e.defaults) as Prescription);
  if (v.media) {
    // Only files uploaded for this exercise.
    if (v.media.some((m) => !m.path.startsWith(`training/exercises/${id}/`))) throw new HttpError(422, 'That file belongs to another exercise.');
    const gone = (e.media ?? []).filter((m) => !v.media!.some((x) => x.path === m.path)).map((m) => m.path);
    if (gone.length) await removeStored(gone).catch(() => undefined);
  }
  return withUrls((await repo.update('exercises', id, patch))!);
}

export const MEDIA_TYPES: Record<string, { ext: string; kind: 'image' | 'video' }> = {
  'image/jpeg': { ext: 'jpg', kind: 'image' },
  'image/png': { ext: 'png', kind: 'image' },
  'image/webp': { ext: 'webp', kind: 'image' },
  'video/mp4': { ext: 'mp4', kind: 'video' },
  'video/quicktime': { ext: 'mov', kind: 'video' },
  'video/webm': { ext: 'webm', kind: 'video' },
};

/** A short-lived link the browser uploads a photo or video to; the exercise is then saved with it. */
export async function mediaUpload(id: string, contentType: string) {
  const e = await db().get('exercises', id).catch(() => null);
  if (!e) throw new HttpError(404, 'Exercise not found');
  const t = MEDIA_TYPES[contentType];
  if (!t) throw new HttpError(422, 'Use a JPG, PNG or WebP photo, or an MP4, MOV or WebM video.');
  if ((e.media ?? []).length >= 8) throw new HttpError(422, 'An exercise can have up to 8 photos and videos. Remove one first.');
  const path = `training/exercises/${id}/${Date.now()}-${randomBytes(4).toString('hex')}.${t.ext}`;
  return { path, kind: t.kind, upload: await uploadUrl(path) };
}
