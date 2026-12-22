import { z } from 'zod';
import { db } from '../db';
import type { Exercise, TrainingSession } from '../db/types';
import { HttpError } from '../http/respond';
import { Blocks, describePrescription, forCategory, newId, type Block, type Prescription } from './prescription';

/**
 * Training Block Builder (BODYBUILD IQ): a session is a list of named blocks (warm-up,
 * acceleration, conditioning…), each with a duration, coaching instructions and
 * ordered exercises with their prescription. Sessions are saved as reusable templates
 * and copied into programs.
 */

export const SessionInput = z.object({
  name: z.string().trim().min(2, 'Name the session').max(160),
  description: z.string().trim().max(2000).nullable().optional(),
  blocks: Blocks.default([]),
});

/** Check every exercise exists and keep only the prescription fields its type uses. */
export async function cleanBlocks(blocks: Block[]): Promise<Block[]> {
  const ids = [...new Set(blocks.flatMap((b) => b.items.map((i) => i.exercise_id)))];
  const byId = new Map<string, Exercise>();
  for (const id of ids) {
    const e = await db().get('exercises', id).catch(() => null);
    if (!e) throw new HttpError(422, 'One of the exercises is no longer in the library. Remove it and try again.');
    byId.set(id, e);
  }
  const seen = new Set<string>();
  const unique = (id: string) => {
    let v = id;
    while (seen.has(v)) v = newId();
    seen.add(v);
    return v;
  };
  return blocks.map((b) => ({
    ...b,
    id: unique(b.id),
    instructions: b.instructions || null,
    duration_min: b.duration_min ?? null,
    items: b.items.map((i) => ({ ...i, id: unique(i.id), notes: i.notes || null, prescription: forCategory(byId.get(i.exercise_id)!.category, i.prescription as Prescription) })),
  }));
}

export async function listSessions() {
  const rows = await db().list('training_sessions', { limit: 1000 });
  return rows.filter((s) => s.is_template && !s.archived).sort((a, b) => a.name.localeCompare(b.name));
}

export async function getSession(id: string) {
  return db().get('training_sessions', id).catch(() => null);
}

export async function createSession(raw: unknown, actor: string): Promise<TrainingSession> {
  const v = SessionInput.parse(raw);
  return db().insert('training_sessions', { name: v.name, description: v.description || null, blocks: await cleanBlocks(v.blocks), is_template: true, archived: false, created_by: actor.slice(0, 200) } as Partial<TrainingSession> as TrainingSession);
}

export async function updateSession(id: string, raw: unknown): Promise<TrainingSession> {
  const v = SessionInput.partial().extend({ archived: z.boolean().optional() }).parse(raw);
  const s = await getSession(id);
  if (!s) throw new HttpError(404, 'Session not found');
  const patch: Partial<TrainingSession> = {};
  if (v.name !== undefined) patch.name = v.name;
  if (v.description !== undefined) patch.description = v.description || null;
  if (v.blocks !== undefined) patch.blocks = await cleanBlocks(v.blocks);
  if (v.archived !== undefined) patch.archived = v.archived;
  return (await db().update('training_sessions', id, patch))!;
}

/** A copy with new block and item ids – "Save as a new template". */
export async function duplicateSession(id: string, actor: string, name?: string): Promise<TrainingSession> {
  const s = await getSession(id);
  if (!s) throw new HttpError(404, 'Session not found');
  const blocks = (s.blocks as Block[]).map((b) => ({ ...b, id: newId(), items: b.items.map((i) => ({ ...i, id: newId() })) }));
  return db().insert('training_sessions', { name: (name ?? `${s.name} (copy)`).slice(0, 160), description: s.description, blocks, is_template: true, archived: false, created_by: actor.slice(0, 200) } as Partial<TrainingSession> as TrainingSession);
}

/** Plain-text session sheet (for previews and emails). */
export async function sessionSummary(blocks: Block[]): Promise<string[]> {
  const lines: string[] = [];
  for (const b of blocks) {
    lines.push(`${b.name}${b.duration_min ? ` (${b.duration_min} min)` : ''}`);
    for (const i of b.items) {
      const e = await db().get('exercises', i.exercise_id).catch(() => null);
      if (!e) continue;
      const rx = describePrescription(e.category, i.prescription as Prescription);
      lines.push(`  • ${e.name}${rx ? ` – ${rx}` : ''}`);
    }
  }
  return lines;
}
