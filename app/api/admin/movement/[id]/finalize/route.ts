import { handler, json, readJson, requireAdmin } from '@/lib/http/respond';
import { finalizeAnalysis } from '@/lib/movement/service';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;
type Ctx = { params: Promise<{ id: string }> };

/** After the uploads: records the files, makes the athlete's private link and emails it when asked. */
export const POST = handler(async (req, { params }: Ctx) => {
  await requireAdmin(req, 'movement:use');
  return json(await finalizeAnalysis((await params).id, await readJson(req)));
});
