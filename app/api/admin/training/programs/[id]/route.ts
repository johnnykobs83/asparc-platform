import { error, handler, json, readJson, requireAdmin } from '@/lib/http/respond';
import { training } from '@/lib/training/http';
import { getProgram, updateProgram } from '@/lib/training/programs';

export const dynamic = 'force-dynamic';
type Ctx = { params: Promise<{ id: string }> };

export const GET = handler(async (req, { params }: Ctx) => {
  await requireAdmin(req, 'training:use');
  const id = (await params).id;
  return training(async () => {
    const p = await getProgram(id);
    return p ? json({ program: p }) : error('Program not found', 404);
  });
});

/** Edit a template – or one client's own copy (assigned programs are copies). */
export const PATCH = handler(async (req, { params }: Ctx) => {
  await requireAdmin(req, 'training:use');
  const id = (await params).id;
  const body = await readJson(req, 500_000);
  return training(async () => json({ program: await updateProgram(id, body) }));
});
