import { handler, json, readJson, requireAdmin } from '@/lib/http/respond';
import { createSession, listSessions } from '@/lib/performance/service';

export const dynamic = 'force-dynamic';

export const GET = handler(async (req) => {
  await requireAdmin(req, 'performance:use');
  return json({ sessions: await listSessions() });
});

/** A testing day: name, date, tests and athletes (a team brings its active athletes). */
export const POST = handler(async (req) => {
  const s = await requireAdmin(req, 'performance:use');
  return json({ session: await createSession(await readJson(req, 16_000), s) }, 201);
});
