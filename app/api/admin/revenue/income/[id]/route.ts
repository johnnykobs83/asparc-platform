import { db } from '@/lib/db';
import { error, handler, json, requireAdmin } from '@/lib/http/respond';

export const dynamic = 'force-dynamic';

/** Remove a one-off income entry entered by mistake. */
export const DELETE = handler(async (req, { params }: { params: Promise<{ id: string }> }) => {
  await requireAdmin(req, 'revenue:view');
  const id = (await params).id;
  const row = await db().get('other_income', id).catch(() => null);
  if (!row) return error('Income entry not found', 404);
  await db().remove('other_income', id);
  return json({ ok: true });
});
