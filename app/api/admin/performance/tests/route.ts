import { handler, json, readJson, requireAdmin } from '@/lib/http/respond';
import { createCustomTest, listCustomTests } from '@/lib/performance/custom';

export const dynamic = 'force-dynamic';

/** Tests staff have built in the dashboard. */
export const GET = handler(async (req) => {
  await requireAdmin(req, 'performance:use');
  return json({ tests: await listCustomTests() });
});

/** Build a new test: name, unit, direction, range, trials, left/right, protocol, noise, benchmarks with their source. */
export const POST = handler(async (req) => {
  const session = await requireAdmin(req, 'performance:use');
  return json({ test: await createCustomTest(await readJson(req, 64_000), session) }, 201);
});
