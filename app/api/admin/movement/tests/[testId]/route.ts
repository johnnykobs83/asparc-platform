import { handler, json, readJson, requireAdmin } from '@/lib/http/respond';
import { removeTest, updateTest } from '@/lib/movement/service';

export const dynamic = 'force-dynamic';
type Ctx = { params: Promise<{ testId: string }> };

/** Re-scores a saved test after adjustments (timing marks, foot strikes, side). */
export const PUT = handler(async (req, { params }: Ctx) => {
  await requireAdmin(req, 'movement:use');
  return json(await updateTest((await params).testId, await readJson(req, 64_000)));
});

/** Removes one test (and its media) from a report. */
export const DELETE = handler(async (req, { params }: Ctx) => {
  await requireAdmin(req, 'movement:use');
  await removeTest((await params).testId);
  return json({ ok: true });
});
