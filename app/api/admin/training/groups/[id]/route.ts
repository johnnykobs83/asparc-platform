import { handler, json, readJson, requireAdmin } from '@/lib/http/respond';
import { saveGroup } from '@/lib/training/clients';
import { training } from '@/lib/training/http';

export const dynamic = 'force-dynamic';

export const PATCH = handler(async (req, { params }: { params: Promise<{ id: string }> }) => {
  const s = await requireAdmin(req, 'training:use');
  const id = (await params).id;
  const body = await readJson(req, 40_000);
  return training(async () => json({ group: await saveGroup(id, body, s.email) }));
});
