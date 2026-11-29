import { handler, json, readJson, requireAdmin } from '@/lib/http/respond';
import { addTest } from '@/lib/movement/service';

export const dynamic = 'force-dynamic';
type Ctx = { params: Promise<{ id: string }> };

/** Saves an analysed test to the report (and the athlete's profile). Returns upload links for its replay and key frame. */
export const POST = handler(async (req, { params }: Ctx) => {
  const s = await requireAdmin(req, 'movement:use');
  return json(await addTest((await params).id, await readJson(req, 64_000), s), 201);
});
