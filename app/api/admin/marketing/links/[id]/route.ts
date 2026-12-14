import { db } from '@/lib/db';
import { error, handler, json, readJson, requireAdmin } from '@/lib/http/respond';
import { LinkInput } from '@/lib/marketing/links';

export const dynamic = 'force-dynamic';

/** Edit a link. The slug can't change once made – it may already be printed on flyers. */
export const PATCH = handler(async (req, { params }: { params: Promise<{ id: string }> }) => {
  await requireAdmin(req, 'marketing:manage');
  const id = (await params).id;
  const patch = LinkInput.omit({ slug: true }).partial().strict().parse(await readJson(req));
  const link = await db().update('marketing_links', id, patch);
  return link ? json({ link }) : error('Link not found', 404);
});
