import { handler, json, requireAdmin } from '@/lib/http/respond';
import { listAthletes, listSessions, listTeams } from '@/lib/performance/service';

export const dynamic = 'force-dynamic';

/** Everything the Performance Testing section opens with: teams, athletes and sessions. */
export const GET = handler(async (req) => {
  await requireAdmin(req, 'performance:use');
  const [teams, athletes, sessions] = await Promise.all([listTeams(), listAthletes(), listSessions()]);
  return json({ teams, athletes, sessions });
});
