import { handler, json, requireAdmin } from '@/lib/http/respond';
import { listCustomTests } from '@/lib/performance/custom';
import { listAthletes, listSessions, listTeams } from '@/lib/performance/service';

export const dynamic = 'force-dynamic';

/** Everything the Performance Testing section opens with: teams, athletes, sessions and the tests staff have built. */
export const GET = handler(async (req) => {
  await requireAdmin(req, 'performance:use');
  const [teams, athletes, sessions, custom_tests] = await Promise.all([listTeams(), listAthletes(), listSessions(), listCustomTests()]);
  return json({ teams, athletes, sessions, custom_tests });
});
