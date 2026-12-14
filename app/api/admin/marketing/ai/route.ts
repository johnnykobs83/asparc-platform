import { z } from 'zod';
import { error, handler, json, readJson, requireAdmin } from '@/lib/http/respond';
import { draftCaption, draftEmail } from '@/lib/marketing/ai';
import { rateLimit } from '@/lib/security/ratelimit';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

/** AI drafts for a caption or a news email. Drafts only – nothing is posted or sent. */
export const POST = handler(async (req) => {
  const s = await requireAdmin(req, 'marketing:manage');
  if (!rateLimit(`marketing-ai:${s.sub}`, 20, 10 * 60_000).ok) return error('That’s a lot of drafts – please wait a few minutes.', 429);
  const b = z
    .object({ kind: z.enum(['caption', 'email']), brief: z.string().trim().min(5, 'Say what the post or email is about').max(1500), channel: z.string().max(20).default('instagram'), format: z.string().max(20).default('post') })
    .parse(await readJson(req));
  return json(b.kind === 'caption' ? await draftCaption(b.brief, b.channel, b.format) : await draftEmail(b.brief));
});
