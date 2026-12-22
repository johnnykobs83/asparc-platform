import { handler, json, readJson, requireAdmin } from '@/lib/http/respond';
import { assignmentDetail, updateAssignment } from '@/lib/training/clients';
import { training } from '@/lib/training/http';

export const dynamic = 'force-dynamic';
type Ctx = { params: Promise<{ id: string }> };

/** One client's program, logs and (for their coach or an owner/manager) nutrition and measurements. */
export const GET = handler(async (req, { params }: Ctx) => {
  const s = await requireAdmin(req, 'training:use');
  const id = (await params).id;
  return training(async () => json(await assignmentDetail(id, s)));
});

/** Pause, complete or cancel; change the start date or coach. */
export const PATCH = handler(async (req, { params }: Ctx) => {
  await requireAdmin(req, 'training:use');
  const id = (await params).id;
  const body = await readJson(req, 4_000);
  return training(async () => json({ assignment: await updateAssignment(id, body) }));
});
