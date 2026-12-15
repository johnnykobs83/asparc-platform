import { env } from '@/lib/config/env';
import { error, handler, json } from '@/lib/http/respond';
import { continueCampaigns } from '@/lib/marketing/email';
import { runCampaignBot } from '@/lib/marketing/bot';
import { runReviewRequests } from '@/lib/marketing/reviews';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

/** Daily (vercel.json, ~9:30 am Melbourne): review requests, the rest of any capped email send, and the campaign bot. */
export const GET = handler(async (req) => {
  if (!env.cronSecret) return error('CRON_SECRET is not configured', 503);
  if (req.headers.get('authorization') !== `Bearer ${env.cronSecret}`) return error('Unauthorised', 401);
  const reviews = await runReviewRequests().catch((e) => ({ error: String(e) }));
  const emails = await continueCampaigns().catch((e) => ({ error: String(e) }));
  const bot = await runCampaignBot().catch((e) => ({ error: String(e) }));
  return json({ ok: true, reviews, emails, bot });
});
