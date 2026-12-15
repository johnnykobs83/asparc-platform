import { z } from 'zod';
import { db } from '@/lib/db';
import { error, handler, json, readJson, requireAdmin } from '@/lib/http/respond';
import { isOpenAIConfigured } from '@/lib/ai/openai';
import { metaPublishing } from '@/lib/integrations/meta-publish';
import { isResendConfigured } from '@/lib/integrations/resend';
import { runCampaignBot, sendWeeklyReport } from '@/lib/marketing/bot';
import { weekStart } from '@/lib/marketing/bot-report';
import { botRecipients, getBotSettings, saveBotSettings } from '@/lib/marketing/bot-settings';
import { addDays, melbourneDate } from '@/lib/time/melbourne';

export const dynamic = 'force-dynamic';
export const maxDuration = 120;

const missingTable = (e: unknown) => /ad_spend|bot_events|approval_requested_at|bot_drafted_at|PGRST205|PGRST204|does not exist|42P01|42703/i.test(String(e));

/** Campaign bot: settings, what's waiting for approval, ad spend and the activity log. */
export const GET = handler(async (req) => {
  await requireAdmin(req, 'marketing:manage');
  const settings = await getBotSettings();
  const status = { email: isResendConfigured(), ai: isOpenAIConfigured(), meta: metaPublishing(), recipients: botRecipients(settings) };
  const thisWeek = weekStart(melbourneDate());
  try {
    const repo = db();
    const [posts, campaigns, events, spend] = await Promise.all([
      repo.list('social_posts', { orderBy: 'post_date', ascending: true, limit: 1000 }),
      repo.list('email_campaigns', { eq: { status: 'draft' }, limit: 50 }),
      repo.list('bot_events', { orderBy: 'created_at', ascending: false, limit: 30 }),
      repo.list('ad_spend', { range: { column: 'week_start', gte: addDays(thisWeek, -28) }, limit: 20 }),
    ]);
    const today = melbourneDate();
    return json({
      ready: true,
      settings,
      status,
      this_week: thisWeek,
      waiting: {
        posts: posts.filter((p) => p.status === 'draft' && p.post_date >= today),
        campaigns,
      },
      approved: posts.filter((p) => p.status === 'ready' && p.post_date >= today),
      events,
      spend,
    });
  } catch (e) {
    if (missingTable(e)) return json({ ready: false, settings, status, this_week: thisWeek, waiting: { posts: [], campaigns: [] }, approved: [], events: [], spend: [] });
    throw e;
  }
});

export const PUT = handler(async (req) => {
  const s = await requireAdmin(req, 'marketing:manage');
  return json({ settings: await saveBotSettings(await readJson(req), s.email) });
});

/** { action: 'run' } runs today's jobs now; { action: 'report' } emails the weekly report now. */
export const POST = handler(async (req) => {
  await requireAdmin(req, 'marketing:manage');
  const { action } = z.object({ action: z.enum(['run', 'report']) }).parse(await readJson(req));
  if (!isResendConfigured()) return error('Email isn’t set up, so the bot can’t reach you.', 503);
  if (action === 'run') return json(await runCampaignBot({ force: true }));
  const settings = await getBotSettings();
  if (!botRecipients(settings).length) return error('Add an email address for the bot first.', 422);
  return json({ sent: await sendWeeklyReport(settings) });
});
