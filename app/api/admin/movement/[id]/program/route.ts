import { handler, json, readJson, requireAdmin } from '@/lib/http/respond';
import { shareProgram } from '@/lib/movement/service';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;
type Ctx = { params: Promise<{ id: string }> };

/** The practitioner chooses which exercises the athlete sees (items: null stops sharing), and can email them. */
export const POST = handler(async (req, { params }: Ctx) => {
  const s = await requireAdmin(req, 'movement:use');
  return json(await shareProgram((await params).id, await readJson(req, 8_000), s));
});
