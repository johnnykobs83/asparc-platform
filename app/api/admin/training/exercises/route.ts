import { handler, json, readJson, requireAdmin } from '@/lib/http/respond';
import { training } from '@/lib/training/http';
import { createExercise, listExercises } from '@/lib/training/library';

export const dynamic = 'force-dynamic';

/** The exercise library (starter exercises are added on first use). ?archived=1 includes archived ones. */
export const GET = handler(async (req) => {
  await requireAdmin(req, 'training:use');
  const includeArchived = new URL(req.url).searchParams.get('archived') === '1';
  return training(async () => json({ exercises: await listExercises({ includeArchived }) }));
});

/** A coach's own exercise, saved into the library for future programs. */
export const POST = handler(async (req) => {
  const s = await requireAdmin(req, 'training:use');
  const body = await readJson(req, 20_000);
  return training(async () => json({ exercise: await createExercise(body, s.email) }, 201));
});
