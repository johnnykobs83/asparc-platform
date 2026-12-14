import { db } from '@/lib/db';
import { error, handler, json, readJson, requireAdmin } from '@/lib/http/respond';
import { CampaignInput } from '@/lib/marketing/email';

export const dynamic = 'force-dynamic';

export const PATCH = handler(async (req, { params }: { params: Promise<{ id: string }> }) => {
  await requireAdmin(req, 'marketing:manage');
  const id = (await params).id;
  const current = await db().get('email_campaigns', id);
  if (!current) return error('Campaign not found', 404);
  if (current.status !== 'draft') return error('A campaign can’t be edited once it has been sent. Duplicate it instead.', 409);
  const patch = CampaignInput.partial().strict().parse(await readJson(req));
  return json({ campaign: await db().update('email_campaigns', id, patch) });
});

export const DELETE = handler(async (req, { params }: { params: Promise<{ id: string }> }) => {
  await requireAdmin(req, 'marketing:manage');
  const id = (await params).id;
  const current = await db().get('email_campaigns', id);
  if (!current) return error('Campaign not found', 404);
  if (current.status !== 'draft') return error('Sent campaigns are kept as a record.', 409);
  await db().remove('email_campaigns', id);
  return json({ ok: true });
});
