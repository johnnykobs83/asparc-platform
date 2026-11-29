import { z } from 'zod';
import { handler, json, readJson, requireAdmin } from '@/lib/http/respond';
import { attachToClient, deleteAnalysis } from '@/lib/movement/service';

export const dynamic = 'force-dynamic';
type Ctx = { params: Promise<{ id: string }> };

/** Attach to (or detach from) a client profile. */
export const PATCH = handler(async (req, { params }: Ctx) => {
  await requireAdmin(req, 'movement:use');
  const { customer_id } = z.object({ customer_id: z.string().uuid().nullable() }).parse(await readJson(req));
  return json({ analysis: await attachToClient((await params).id, customer_id) });
});

/** Deletes the analysis and its stored video and report. Owner only. */
export const DELETE = handler(async (req, { params }: Ctx) => {
  await requireAdmin(req, 'data:delete');
  await deleteAnalysis((await params).id);
  return json({ ok: true });
});
