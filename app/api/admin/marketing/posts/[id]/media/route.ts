import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import { db } from '@/lib/db';
import { error, handler, json, readJson, requireAdmin } from '@/lib/http/respond';
import { MEDIA_TYPES } from '@/lib/marketing/social';
import { signedUrl, uploadUrl } from '@/lib/storage/files';

export const dynamic = 'force-dynamic';

/**
 * A photo or video for a post (used for auto-posting and the posting pack). The browser uploads
 * straight to private storage with a short-lived link; then the post is saved with media_path.
 */
export const POST = handler(async (req, { params }: { params: Promise<{ id: string }> }) => {
  await requireAdmin(req, 'marketing:manage');
  const id = (await params).id;
  if (!(await db().get('social_posts', id))) return error('Post not found', 404);
  const { content_type } = z.object({ content_type: z.string().max(60) }).parse(await readJson(req, 2_000));
  const ext = MEDIA_TYPES[content_type];
  if (!ext) return error('Use a JPG or PNG photo, or an MP4 or MOV video.', 422);
  const path = `marketing/posts/${id}/${Date.now()}-${randomBytes(4).toString('hex')}.${ext}`;
  return json({ path, upload: await uploadUrl(path) });
});

/** A short-lived link to view the post's uploaded file. */
export const GET = handler(async (req, { params }: { params: Promise<{ id: string }> }) => {
  await requireAdmin(req, 'marketing:manage');
  const post = await db().get('social_posts', (await params).id);
  if (!post?.media_path) return error('No file uploaded', 404);
  return json({ url: await signedUrl(post.media_path, 3600) });
});
