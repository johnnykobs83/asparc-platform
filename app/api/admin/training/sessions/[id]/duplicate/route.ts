import { z } from 'zod';
import { handler, json, readJson, requireAdmin } from '@/lib/http/respond';
import { training } from '@/lib/training/http';
import { duplicateSession } from '@/lib/training/sessions';

export const dynamic = 'force-dynamic';

/** Save a copy as a new template. */
export const POST = handler(async (req, { params }: { params: Promise<{ id: string }> }) => {
  const s = await requireAdmin(req, 'training:use');
  const id = (await params).id;
  const { name } = z.object({ name: z.string().trim().min(2).max(160).optional() }).parse(await readJson(req, 2_000).catch(() => ({})));
  return training(async () => json({ session: await duplicateSession(id, s.email, name) }, 201));
});
