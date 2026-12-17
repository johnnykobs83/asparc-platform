import { handler, json, readJson, requireAdmin } from '@/lib/http/respond';
import { sendReport } from '@/lib/performance/service';

export const dynamic = 'force-dynamic';
type Ctx = { params: Promise<{ id: string }> };

/** A fresh 30-day private link, optionally emailed to the athlete. */
export const POST = handler(async (req, { params }: Ctx) => {
  await requireAdmin(req, 'performance:use');
  return json(await sendReport((await params).id, await readJson(req, 2_000)));
});
