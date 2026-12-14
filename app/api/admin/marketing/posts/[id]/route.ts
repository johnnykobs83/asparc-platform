import { db } from '@/lib/db';
import { error, handler, json, readJson, requireAdmin } from '@/lib/http/respond';
import { PostInput } from '@/lib/marketing/social';

export const dynamic = 'force-dynamic';

export const PATCH = handler(async (req, { params }: { params: Promise<{ id: string }> }) => {
  await requireAdmin(req, 'marketing:manage');
  const id = (await params).id;
  const patch = PostInput.partial().strict().parse(await readJson(req));
  const post = await db().update('social_posts', id, patch);
  return post ? json({ post }) : error('Post not found', 404);
});

export const DELETE = handler(async (req, { params }: { params: Promise<{ id: string }> }) => {
  await requireAdmin(req, 'marketing:manage');
  const id = (await params).id;
  if (!(await db().get('social_posts', id))) return error('Post not found', 404);
  await db().remove('social_posts', id);
  return json({ ok: true });
});
