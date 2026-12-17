import { handler, json, readJson, requireAdmin } from '@/lib/http/respond';
import { createTeam, listTeams } from '@/lib/performance/service';

export const dynamic = 'force-dynamic';

export const GET = handler(async (req) => {
  await requireAdmin(req, 'performance:use');
  return json({ teams: await listTeams() });
});

export const POST = handler(async (req) => {
  await requireAdmin(req, 'performance:use');
  return json({ team: await createTeam(await readJson(req, 8_000)) }, 201);
});
