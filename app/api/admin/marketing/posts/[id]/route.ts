import { db } from '@/lib/db';
import { error, handler, json, readJson, requireAdmin } from '@/lib/http/respond';
import { PostInput } from '@/lib/marketing/social';

export const dynamic = 'force-dynamic';

export const PATCH = handler(async (req, { params }: { params: Promise<{ id: string }> }) => {
  const id = (await params).id;
  const s = await requireAdmin(req, 'marketing:manage');
  const patch = PostInput.partial().strict().parse(await readJson(req));
  const current = await db().get('social_posts', id);
  if (!current) return error('Post not found', 404);
  // "Ready" is the approval: the campaign bot only posts or sends a pack for approved posts.
  const approval =
    patch.status === 'ready' && current.status !== 'ready'
      ? { approved_at: new Date().toISOString(), approved_by: s.email, publish_error: null }
      : patch.status && patch.status !== 'ready' && patch.status !== 'posted' && current.status === 'ready'
        ? { approved_at: null, approved_by: null, pack_sent_at: null }
        : {};
  const post = await db().update('social_posts', id, { ...patch, ...approval });
  return post ? json({ post }) : error('Post not found', 404);
});

export const DELETE = handler(async (req, { params }: { params: Promise<{ id: string }> }) => {
  await requireAdmin(req, 'marketing:manage');
  const id = (await params).id;
  if (!(await db().get('social_posts', id))) return error('Post not found', 404);
  await db().remove('social_posts', id);
  return json({ ok: true });
});
