import { db } from '@/lib/db';
import { error, handler, json, requireAdmin } from '@/lib/http/respond';

export const dynamic = 'force-dynamic';

/** Remove time off (e.g. someone came back early) – those times become bookable again. */
export const DELETE = handler(async (req, { params }: { params: Promise<{ id: string }> }) => {
  await requireAdmin(req, 'bookings:write');
  const id = (await params).id;
  if (!(await db().get('practitioner_time_off', id))) return error('Time off not found', 404);
  await db().remove('practitioner_time_off', id);
  return json({ ok: true });
});
