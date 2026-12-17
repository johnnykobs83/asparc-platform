import { handler, json, readJson, requireAdmin } from '@/lib/http/respond';
import { shareProgram } from '@/lib/performance/service';

export const dynamic = 'force-dynamic';
type Ctx = { params: Promise<{ id: string }> };

/** The coach chooses which exercises the athlete sees (items: null stops sharing). */
export const POST = handler(async (req, { params }: Ctx) => {
  const s = await requireAdmin(req, 'performance:use');
  return json(await shareProgram((await params).id, await readJson(req, 8_000), s));
});
