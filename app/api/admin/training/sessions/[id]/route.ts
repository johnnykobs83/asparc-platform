import { error, handler, json, readJson, requireAdmin } from '@/lib/http/respond';
import { training } from '@/lib/training/http';
import { getSession, updateSession } from '@/lib/training/sessions';

export const dynamic = 'force-dynamic';
type Ctx = { params: Promise<{ id: string }> };

export const GET = handler(async (req, { params }: Ctx) => {
  await requireAdmin(req, 'training:use');
  const id = (await params).id;
  return training(async () => {
    const s = await getSession(id);
    return s ? json({ session: s }) : error('Session not found', 404);
  });
});

/** Save the session's blocks, rename it, or archive it ({ archived: true }). */
export const PATCH = handler(async (req, { params }: Ctx) => {
  await requireAdmin(req, 'training:use');
  const id = (await params).id;
  const body = await readJson(req, 200_000);
  return training(async () => json({ session: await updateSession(id, body) }));
});
