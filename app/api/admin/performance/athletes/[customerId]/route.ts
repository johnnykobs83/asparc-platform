import { handler, json, readJson, requireAdmin } from '@/lib/http/respond';
import { athleteHistory, updateAthlete } from '@/lib/performance/service';

export const dynamic = 'force-dynamic';
type Ctx = { params: Promise<{ customerId: string }> };

/** The client's testing profile, every result grouped by test, and their reports. */
export const GET = handler(async (req, { params }: Ctx) => {
  await requireAdmin(req, 'performance:use');
  return json(await athleteHistory((await params).customerId));
});

export const PATCH = handler(async (req, { params }: Ctx) => {
  await requireAdmin(req, 'performance:use');
  return json({ athlete: await updateAthlete((await params).customerId, await readJson(req, 8_000)) });
});
