import { handler, json, readJson, requireAdmin } from '@/lib/http/respond';
import { deleteCustomTest, updateCustomTest } from '@/lib/performance/custom';

export const dynamic = 'force-dynamic';
type Ctx = { params: Promise<{ id: string }> };

/** Edit or archive a test. Unit, direction and left/right are locked once results use it. */
export const PATCH = handler(async (req, { params }: Ctx) => {
  await requireAdmin(req, 'performance:use');
  return json({ test: await updateCustomTest((await params).id, await readJson(req, 64_000)) });
});

/** Deletes a test no results use (otherwise archive it). Owner only. */
export const DELETE = handler(async (req, { params }: Ctx) => {
  await requireAdmin(req, 'data:delete');
  await deleteCustomTest((await params).id);
  return json({ ok: true });
});
