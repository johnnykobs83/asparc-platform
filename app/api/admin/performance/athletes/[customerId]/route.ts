import { handler, json, readJson, requireAdmin } from '@/lib/http/respond';
import { updateAthlete } from '@/lib/performance/service';

export const dynamic = 'force-dynamic';
type Ctx = { params: Promise<{ customerId: string }> };

export const PATCH = handler(async (req, { params }: Ctx) => {
  await requireAdmin(req, 'performance:use');
  return json({ athlete: await updateAthlete((await params).customerId, await readJson(req, 8_000)) });
});
