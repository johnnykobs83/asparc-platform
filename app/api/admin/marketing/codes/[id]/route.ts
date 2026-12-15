import { z } from 'zod';
import { db } from '@/lib/db';
import { refreshPublicSiteData } from '@/lib/kb/cached';
import { error, handler, json, readJson, requireAdmin } from '@/lib/http/respond';

export const dynamic = 'force-dynamic';

/**
 * Codes can be switched on/off and have their end date or use limit changed. The discount itself
 * can't change after it's made (people may already have it) – make a new code instead.
 */
export const PATCH = handler(async (req, { params }: { params: Promise<{ id: string }> }) => {
  await requireAdmin(req, 'marketing:manage');
  const id = (await params).id;
  const patch = z
    .object({
      active: z.boolean(),
      ends_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
      max_uses: z.number().int().positive().max(100000).nullable(),
      description: z.string().trim().min(2).max(200),
      show_on_site: z.boolean(),
    })
    .partial()
    .strict()
    .parse(await readJson(req));
  const code = await db().update('promo_codes', id, patch);
  refreshPublicSiteData();
  return code ? json({ code }) : error('Code not found', 404);
});
