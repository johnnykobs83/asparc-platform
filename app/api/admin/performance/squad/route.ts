import { handler, json, requireAdmin } from '@/lib/http/respond';
import { squadOverview } from '@/lib/performance/service';

export const dynamic = 'force-dynamic';

/** Latest results per athlete, domain profiles, squad average and leaderboards. ?team_id= for one team. */
export const GET = handler(async (req) => {
  await requireAdmin(req, 'performance:use');
  return json(await squadOverview(new URL(req.url).searchParams.get('team_id')));
});
