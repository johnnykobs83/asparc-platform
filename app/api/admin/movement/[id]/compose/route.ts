import { handler, json, requireAdmin } from '@/lib/http/respond';
import { composeReport } from '@/lib/movement/service';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;
type Ctx = { params: Promise<{ id: string }> };

/** Finishing the session: AI overview across every test, the combined program, and the PDF upload link. */
export const POST = handler(async (req, { params }: Ctx) => {
  await requireAdmin(req, 'movement:use');
  return json(await composeReport((await params).id));
});
