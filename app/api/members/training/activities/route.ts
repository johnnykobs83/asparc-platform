import { assertSameOrigin, handler, json, readJson } from '@/lib/http/respond';
import { training } from '@/lib/training/http';
import { logActivity, trainingMember } from '@/lib/training/member';

export const dynamic = 'force-dynamic';

/** Steps, incline treadmill, rowing, mobility… recorded as separate activities. */
export const POST = handler(async (req) => {
  assertSameOrigin(req);
  const m = await trainingMember(req);
  const body = await readJson(req, 4_000);
  return training(async () => json({ activity: await logActivity(m, body) }, 201));
});
