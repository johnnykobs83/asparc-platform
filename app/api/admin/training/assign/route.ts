import { handler, json, readJson, requireAdmin } from '@/lib/http/respond';
import { training } from '@/lib/training/http';
import { assignProgram } from '@/lib/training/programs';

export const dynamic = 'force-dynamic';

/** Assign a program (or a single session) to a client or a group. Each gets an adjustable copy. */
export const POST = handler(async (req) => {
  const s = await requireAdmin(req, 'training:use');
  const body = await readJson(req, 20_000);
  return training(async () => json(await assignProgram(body, s.email), 201));
});
