import { handler, json, readJson, requireAdmin } from '@/lib/http/respond';
import { saveResults } from '@/lib/performance/service';

export const dynamic = 'force-dynamic';
type Ctx = { params: Promise<{ id: string }> };

/** Saves results from the entry grid. A null value removes a result. */
export const POST = handler(async (req, { params }: Ctx) => {
  const s = await requireAdmin(req, 'performance:use');
  return json(await saveResults((await params).id, await readJson(req, 400_000), s));
});
