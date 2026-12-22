import { handler, json, requireAdmin } from '@/lib/http/respond';
import { training } from '@/lib/training/http';
import { duplicateProgram } from '@/lib/training/programs';

export const dynamic = 'force-dynamic';

export const POST = handler(async (req, { params }: { params: Promise<{ id: string }> }) => {
  const s = await requireAdmin(req, 'training:use');
  const id = (await params).id;
  return training(async () => json({ program: await duplicateProgram(id, s.email) }, 201));
});
