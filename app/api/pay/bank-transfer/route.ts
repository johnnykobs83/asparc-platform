import { clientIp, error, handler, json, readJson } from '@/lib/http/respond';
import { startAcademyTransfer, startServiceTransfer } from '@/lib/payments/bank-transfer';
import { rateLimit } from '@/lib/security/ratelimit';

export const dynamic = 'force-dynamic';

/**
 * The client chose to pay by bank transfer / PayID (amounts over $200).
 * Body: { academy_enrolment_id } for an Academy enrolment, or { service_slug, name, email, phone } for a service.
 * Returns the PayID details and a unique reference; nothing is confirmed until staff see the money arrive.
 */
export const POST = handler(async (req) => {
  const rl = rateLimit(`bank-transfer:${clientIp(req)}`, 10, 10 * 60_000);
  if (!rl.ok) return error('Too many attempts. Please try again shortly.', 429);
  const body = await readJson<Record<string, unknown>>(req, 4_000);
  if (typeof body.website === 'string' && body.website.length > 0) return error('Something went wrong. Please try again.', 400); // honeypot
  const transfer = typeof body.academy_enrolment_id === 'string' ? await startAcademyTransfer(body.academy_enrolment_id) : await startServiceTransfer(body);
  return json({ ok: true, transfer }, 201, { 'Cache-Control': 'no-store' });
});
