import { z } from 'zod';
import { clientIp, error, handler, json, readJson } from '@/lib/http/respond';
import { joinTeam } from '@/lib/performance/service';
import { rateLimit } from '@/lib/security/ratelimit';

export const dynamic = 'force-dynamic';

/** The public team sign-up form. Rate limited; a filled honeypot is silently accepted. */
export const POST = handler(async (req) => {
  if (!rateLimit(`perf-join:${clientIp(req)}`, 10, 10 * 60_000).ok) return error('Too many sign-ups from here. Please try again shortly.', 429);
  const { token, ...body } = await readJson<Record<string, unknown>>(req, 8_000);
  if (typeof body.website === 'string' && body.website.length > 0) return json({ ok: true, team: 'the' });
  return json(await joinTeam(z.string().min(16).max(64).parse(token), body), 201);
});
