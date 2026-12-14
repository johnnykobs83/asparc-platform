import { env } from '../config/env';
import { db } from '../db';
import { isOpenAIConfigured } from '../ai/openai';
import { isResendConfigured } from '../integrations/resend';
import { listServices } from '../kb/service';
import { LINK_CHANNELS } from './attribution';
import { audience, dailyCap } from './email';
import { getReviewSettings, recentVisits } from './reviews';

/** Missing-table errors before migration 000019 is applied. */
export const isMissingMarketingTable = (e: unknown) => /marketing_links|promo_codes|email_campaigns|email_sends|review_requests|social_posts|PGRST205|does not exist|42P01/i.test(String(e));

/** Everything the Marketing section shows, in one load. */
export async function marketingOverview() {
  const repo = db();
  const base = {
    site_url: env.siteUrl,
    email_configured: isResendConfigured(),
    ai_configured: isOpenAIConfigured(),
    daily_cap: dailyCap(),
    channels: Object.entries(LINK_CHANNELS).map(([key, c]) => ({ key, label: c.label })),
    services: (await listServices()).filter((s) => s.price_status !== 'on_enquiry' && s.price_cents != null).map((s) => ({ slug: s.slug, name: s.name, price_cents: s.price_cents })),
  };
  try {
    const [links, codes, campaigns, posts, people, reviewSettings, visits] = await Promise.all([
      repo.list('marketing_links', { orderBy: 'created_at', ascending: false, limit: 500 }),
      repo.list('promo_codes', { orderBy: 'created_at', ascending: false, limit: 500 }),
      repo.list('email_campaigns', { orderBy: 'created_at', ascending: false, limit: 200 }),
      repo.list('social_posts', { orderBy: 'post_date', ascending: true, limit: 1000 }),
      audience(),
      getReviewSettings(),
      recentVisits(),
    ]);
    return { ready: true, ...base, links, codes, campaigns, posts, subscribers: people.length, reviews: { settings: reviewSettings, visits } };
  } catch (e) {
    if (isMissingMarketingTable(e)) return { ready: false, ...base, links: [], codes: [], campaigns: [], posts: [], subscribers: 0, reviews: { settings: null, visits: [] } };
    throw e;
  }
}
