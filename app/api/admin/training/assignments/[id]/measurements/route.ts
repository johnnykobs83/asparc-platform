import { db } from '@/lib/db';
import { error, handler, json, readJson, requireAdmin } from '@/lib/http/respond';
import { canSeeHealth } from '@/lib/training/clients';
import { training } from '@/lib/training/http';
import { addMeasurement } from '@/lib/training/programs';

export const dynamic = 'force-dynamic';

/** Record body measurements (only the ones taken). Health information: coach or owner/manager. */
export const POST = handler(async (req, { params }: { params: Promise<{ id: string }> }) => {
  const s = await requireAdmin(req, 'training:use');
  const id = (await params).id;
  const body = await readJson(req, 4_000);
  return training(async () => {
    const a = await db().get('training_assignments', id).catch(() => null);
    if (!a) return error('Assignment not found', 404);
    if (!canSeeHealth(s, a)) return error('Only this client’s coach, an owner or a manager can see and record measurements.', 403);
    return json({ measurement: await addMeasurement(a.customer_id, body, s.email) }, 201);
  });
});
