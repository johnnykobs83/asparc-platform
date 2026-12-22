import { handler, json } from '@/lib/http/respond';
import { training } from '@/lib/training/http';
import { memberTraining, trainingMember } from '@/lib/training/member';

export const dynamic = 'force-dynamic';

/** The signed-in member's own programs, targets and logs. */
export const GET = handler(async (req) => {
  const m = await trainingMember(req);
  return training(async () => json(await memberTraining(m), 200, { 'Cache-Control': 'private, no-store' }));
});
