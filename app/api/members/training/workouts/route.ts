import { assertSameOrigin, handler, json, readJson } from '@/lib/http/respond';
import { training } from '@/lib/training/http';
import { logWorkout, trainingMember } from '@/lib/training/member';

export const dynamic = 'force-dynamic';

/** Save today's session: what the member actually did, set by set. */
export const POST = handler(async (req) => {
  assertSameOrigin(req);
  const m = await trainingMember(req);
  const body = await readJson(req, 100_000);
  return training(async () => json({ log: await logWorkout(m, body) }, 201));
});
