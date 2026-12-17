import { z } from 'zod';
import { clientIp, error, handler, json, readJson } from '@/lib/http/respond';
import { optIn } from '@/lib/performance/service';
import { rateLimit } from '@/lib/security/ratelimit';

export const dynamic = 'force-dynamic';

/** From the athlete's report page: start the shared program, book, or buy a program. */
export const POST = handler(async (req) => {
  if (!rateLimit(`perf-optin:${clientIp(req)}`, 20, 10 * 60_000).ok) return error('Too many requests. Please try again shortly.', 429);
  const body = await readJson<Record<string, unknown>>(req, 4_000);
  const token = z.string().min(10).max(400).parse(body.token);
  return json(await optIn(token, { choice: body.choice, service_id: body.service_id }));
});
