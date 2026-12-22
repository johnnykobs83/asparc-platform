import { can } from '@/lib/auth/rbac';
import { error, handler, json, readJson, requireAdmin } from '@/lib/http/respond';
import { training } from '@/lib/training/http';
import { getExercise, updateExercise } from '@/lib/training/library';

export const dynamic = 'force-dynamic';
type Ctx = { params: Promise<{ id: string }> };

export const GET = handler(async (req, { params }: Ctx) => {
  await requireAdmin(req, 'training:use');
  const id = (await params).id;
  return training(async () => {
    const e = await getExercise(id);
    return e ? json({ exercise: e }) : error('Exercise not found', 404);
  });
});

/** Edit an exercise, its photos/videos, or archive it. */
export const PATCH = handler(async (req, { params }: Ctx) => {
  const s = await requireAdmin(req, 'training:use');
  const id = (await params).id;
  const body = await readJson(req, 20_000);
  return training(async () => json({ exercise: await updateExercise(id, body, { actor: s.email, canManage: can(s.role, 'training:manage') }) }));
});
