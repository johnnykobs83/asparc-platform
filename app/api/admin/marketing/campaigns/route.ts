import { db } from '@/lib/db';
import { handler, json, readJson, requireAdmin } from '@/lib/http/respond';
import { CampaignInput } from '@/lib/marketing/email';

export const dynamic = 'force-dynamic';

export const POST = handler(async (req) => {
  const s = await requireAdmin(req, 'marketing:manage');
  const input = CampaignInput.parse(await readJson(req));
  return json({ campaign: await db().insert('email_campaigns', { ...input, created_by: s.email }) }, 201);
});
