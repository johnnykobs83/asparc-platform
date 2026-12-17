import { handler, json, readJson, requireAdmin } from '@/lib/http/respond';
import { deleteTeam, updateTeam } from '@/lib/performance/service';

export const dynamic = 'force-dynamic';
type Ctx = { params: Promise<{ id: string }> };

/** Edit a team, open or close its sign-up link, or make a new link (the old one stops working). */
export const PATCH = handler(async (req, { params }: Ctx) => {
  await requireAdmin(req, 'performance:use');
  return json({ team: await updateTeam((await params).id, await readJson(req, 8_000)) });
});

/** Deletes the team; its athletes stay, without a team. Owner only. */
export const DELETE = handler(async (req, { params }: Ctx) => {
  await requireAdmin(req, 'data:delete');
  await deleteTeam((await params).id);
  return json({ ok: true });
});
