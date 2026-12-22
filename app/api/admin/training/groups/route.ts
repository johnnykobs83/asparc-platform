import { handler, json, readJson, requireAdmin } from '@/lib/http/respond';
import { listGroups, saveGroup } from '@/lib/training/clients';
import { training } from '@/lib/training/http';

export const dynamic = 'force-dynamic';

/** Ad-hoc training groups of any clients. */
export const GET = handler(async (req) => {
  await requireAdmin(req, 'training:use');
  return training(async () => json({ groups: await listGroups() }));
});

export const POST = handler(async (req) => {
  const s = await requireAdmin(req, 'training:use');
  const body = await readJson(req, 40_000);
  return training(async () => json({ group: await saveGroup(null, body, s.email) }, 201));
});
