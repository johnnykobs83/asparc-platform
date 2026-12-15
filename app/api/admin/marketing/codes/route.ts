import { db } from '@/lib/db';
import { error, handler, json, readJson, requireAdmin } from '@/lib/http/respond';
import { refreshPublicSiteData } from '@/lib/kb/cached';
import { PromoInput } from '@/lib/marketing/promo';

export const dynamic = 'force-dynamic';

export const POST = handler(async (req) => {
  const s = await requireAdmin(req, 'marketing:manage');
  const input = PromoInput.parse(await readJson(req));
  if (await db().findOne('promo_codes', { code: input.code })) return error('That code already exists', 409, { fields: { code: 'Already exists' } });
  const code = await db().insert('promo_codes', { ...input, max_uses: input.max_uses ?? null, created_by: s.email });
  refreshPublicSiteData();
  return json({ code }, 201);
});
