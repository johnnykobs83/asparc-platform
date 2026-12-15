import { z } from 'zod';
import { db } from '@/lib/db';
import { handler, json, readJson, requireAdmin } from '@/lib/http/respond';

export const dynamic = 'force-dynamic';

/** Weekly ad spend typed in from Google Ads and Meta Ads Manager (dollars → cents). */
export const PUT = handler(async (req) => {
  const s = await requireAdmin(req, 'marketing:manage');
  const b = z
    .object({
      week_start: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((v) => new Date(`${v}T00:00:00Z`).getUTCDay() === 1, 'Weeks start on a Monday'),
      google_ads_cents: z.number().int().min(0).max(10_000_000).nullable(),
      meta_ads_cents: z.number().int().min(0).max(10_000_000).nullable(),
    })
    .parse(await readJson(req));
  const repo = db();
  const saved = [];
  for (const [channel, cents] of [['google_ads', b.google_ads_cents], ['meta_ads', b.meta_ads_cents]] as const) {
    if (cents == null) continue;
    const existing = await repo.findOne('ad_spend', { week_start: b.week_start, channel });
    saved.push(existing ? await repo.update('ad_spend', existing.id, { amount_cents: cents, entered_by: s.email }) : await repo.insert('ad_spend', { week_start: b.week_start, channel, amount_cents: cents, entered_by: s.email }));
  }
  return json({ spend: saved });
});
