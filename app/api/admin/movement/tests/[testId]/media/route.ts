import { handler, json, requireAdmin } from '@/lib/http/respond';
import { recordTestMedia } from '@/lib/movement/service';

export const dynamic = 'force-dynamic';
type Ctx = { params: Promise<{ testId: string }> };

/** After the phone uploads a test's replay and key frame: records which files are stored. */
export const POST = handler(async (req, { params }: Ctx) => {
  await requireAdmin(req, 'movement:use');
  return json(await recordTestMedia((await params).testId));
});
