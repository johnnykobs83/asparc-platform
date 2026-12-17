import { handler, json, readJson, requireAdmin } from '@/lib/http/respond';
import { listAthletes, upsertAthlete } from '@/lib/performance/service';

export const dynamic = 'force-dynamic';

export const GET = handler(async (req) => {
  await requireAdmin(req, 'performance:use');
  return json({ athletes: await listAthletes({ team_id: new URL(req.url).searchParams.get('team_id') }) });
});

/** Adds a testing profile to an existing client, or creates the client too. */
export const POST = handler(async (req) => {
  await requireAdmin(req, 'performance:use');
  return json({ athlete: await upsertAthlete(await readJson(req, 8_000)) }, 201);
});
