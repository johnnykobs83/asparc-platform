import { z } from 'zod';
import { listBookableServices } from '@/lib/bookings/service';
import { clientIp, error, handler, json, readJson } from '@/lib/http/respond';
import { checkPromo } from '@/lib/marketing/promo';
import { rateLimit } from '@/lib/security/ratelimit';

export const dynamic = 'force-dynamic';

/** Checks an offer code on the booking page. The booking itself checks it again. */
export const POST = handler(async (req) => {
  if (!rateLimit(`promo:${clientIp(req)}`, 20, 10 * 60_000).ok) return error('Too many attempts. Please try again shortly.', 429);
  const b = z.object({ code: z.string().max(40), service_id: z.string().uuid(), email: z.string().max(254).optional() }).parse(await readJson(req, 2_000));
  const service = (await listBookableServices()).find((s) => s.id === b.service_id);
  if (!service) return error('That service cannot be booked online.', 404);
  const r = await checkPromo(b.code, service, b.email?.includes('@') ? b.email : null).catch((e) => {
    if (/promo_codes|PGRST205|does not exist/i.test(String(e))) return { ok: false as const, message: 'That code isn’t valid.' };
    throw e;
  });
  if (!r.ok) return json({ ok: false, message: r.message });
  return json({ ok: true, code: r.promo.code, description: r.promo.description, list_cents: r.listCents, final_cents: r.finalCents, first_visit_only: r.promo.first_visit_only });
});
