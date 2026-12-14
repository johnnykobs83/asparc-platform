import { z } from 'zod';
import { db } from '@/lib/db';
import { error, handler, json, readJson, requireAdmin } from '@/lib/http/respond';
import { audience, previewCampaign, processCampaign, retryFailed, sendTest, startCampaign } from '@/lib/marketing/email';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/** preview · test (to you) · send (to everyone subscribed) · continue · retry (failed ones) · duplicate */
export const POST = handler(async (req, { params }: { params: Promise<{ id: string }> }) => {
  const s = await requireAdmin(req, 'marketing:manage');
  const id = (await params).id;
  const { action, confirm_count } = z
    .object({ action: z.enum(['preview', 'test', 'send', 'continue', 'retry', 'duplicate']), confirm_count: z.number().int().optional() })
    .parse(await readJson(req));
  const c = await db().get('email_campaigns', id);
  if (!c) return error('Campaign not found', 404);
  switch (action) {
    case 'preview': {
      const p = await previewCampaign(c);
      return json({ subject: p.subject, html: p.html, recipients: (await audience()).length });
    }
    case 'test':
      return json({ campaign: await sendTest(c, s.email, s.name) });
    case 'send': {
      // The dashboard shows "Send to N people" – if the list changed since, ask again.
      const n = (await audience()).length;
      if (confirm_count !== n) return error(`The list now has ${n} ${n === 1 ? 'person' : 'people'}. Please check and confirm again.`, 409, { recipients: n });
      return json(await startCampaign(id, s.email));
    }
    case 'continue':
      return json(await processCampaign(id));
    case 'retry':
      return json(await retryFailed(id));
    case 'duplicate': {
      const { name, subject, preheader, heading, body, cta_label, cta_url } = c;
      return json({ campaign: await db().insert('email_campaigns', { name: `${name} (copy)`.slice(0, 120), subject, preheader, heading, body, cta_label, cta_url, created_by: s.email }) }, 201);
    }
  }
});
