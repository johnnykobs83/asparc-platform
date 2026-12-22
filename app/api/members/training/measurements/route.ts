import { assertSameOrigin, handler, json, readJson } from '@/lib/http/respond';
import { training } from '@/lib/training/http';
import { memberMeasurement, trainingMember } from '@/lib/training/member';

export const dynamic = 'force-dynamic';

/** The member records their own measurements (only the ones they took). */
export const POST = handler(async (req) => {
  assertSameOrigin(req);
  const m = await trainingMember(req);
  const body = await readJson(req, 4_000);
  return training(async () => json({ measurement: await memberMeasurement(m, body) }, 201));
});
