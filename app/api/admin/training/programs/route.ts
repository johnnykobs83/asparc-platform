import { handler, json, readJson, requireAdmin } from '@/lib/http/respond';
import { training } from '@/lib/training/http';
import { createProgram, listPrograms } from '@/lib/training/programs';

export const dynamic = 'force-dynamic';

/** Program templates (starter programs such as PROJECT 43 → 44 are added on first use). */
export const GET = handler(async (req) => {
  await requireAdmin(req, 'training:use');
  return training(async () => json({ programs: await listPrograms() }));
});

export const POST = handler(async (req) => {
  const s = await requireAdmin(req, 'training:use');
  const body = await readJson(req, 500_000);
  return training(async () => json({ program: await createProgram(body, s.email) }, 201));
});
