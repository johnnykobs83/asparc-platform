import { handler, json, readJson, requireAdmin } from '@/lib/http/respond';
import { training } from '@/lib/training/http';
import { createSession, listSessions } from '@/lib/training/sessions';

export const dynamic = 'force-dynamic';

/** Reusable session templates built in the Training Block Builder. */
export const GET = handler(async (req) => {
  await requireAdmin(req, 'training:use');
  return training(async () => json({ sessions: await listSessions() }));
});

export const POST = handler(async (req) => {
  const s = await requireAdmin(req, 'training:use');
  const body = await readJson(req, 200_000);
  return training(async () => json({ session: await createSession(body, s.email) }, 201));
});
