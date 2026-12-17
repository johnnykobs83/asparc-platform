import { handler, json, readJson, requireAdmin } from '@/lib/http/respond';
import { deleteSession, sessionDetail, updateSession } from '@/lib/performance/service';

export const dynamic = 'force-dynamic';
type Ctx = { params: Promise<{ id: string }> };

/** The session with its athletes, every saved result and the reports built so far. */
export const GET = handler(async (req, { params }: Ctx) => {
  await requireAdmin(req, 'performance:use');
  return json(await sessionDetail((await params).id));
});

export const PATCH = handler(async (req, { params }: Ctx) => {
  await requireAdmin(req, 'performance:use');
  return json({ session: await updateSession((await params).id, await readJson(req, 16_000)) });
});

/** Deletes the session, its results and reports. Owner only. */
export const DELETE = handler(async (req, { params }: Ctx) => {
  await requireAdmin(req, 'data:delete');
  await deleteSession((await params).id);
  return json({ ok: true });
});
