import { env } from '@/lib/config/env';
import { error, handler, json } from '@/lib/http/respond';
import { continueCampaigns } from '@/lib/marketing/email';
import { runReviewRequests } from '@/lib/marketing/reviews';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/** Daily (vercel.json): review requests for yesterday's visits, and the rest of any capped email send. */
export const GET = handler(async (req) => {
  if (!env.cronSecret) return error('CRON_SECRET is not configured', 503);
  if (req.headers.get('authorization') !== `Bearer ${env.cronSecret}`) return error('Unauthorised', 401);
  const reviews = await runReviewRequests().catch((e) => ({ error: String(e) }));
  const emails = await continueCampaigns().catch((e) => ({ error: String(e) }));
  return json({ ok: true, reviews, emails });
});
