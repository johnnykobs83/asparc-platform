import { z } from 'zod';
import { db } from '@/lib/db';
import { handler, json, readJson, requireAdmin } from '@/lib/http/respond';
import { PostInput, starterPosts } from '@/lib/marketing/social';

export const dynamic = 'force-dynamic';

/** Adds a post, or { starter_from: 'YYYY-MM-DD' } adds the six-week launch ideas from that date. */
export const POST = handler(async (req) => {
  const s = await requireAdmin(req, 'marketing:manage');
  const body = await readJson<Record<string, unknown>>(req);
  const repo = db();
  if (body.starter_from !== undefined) {
    const from = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).parse(body.starter_from);
    const links = await repo.list('marketing_links', { limit: 500 });
    const ids = Object.fromEntries(links.map((l) => [l.slug, l.id]));
    const posts = [];
    for (const p of starterPosts(from, ids)) posts.push(await repo.insert('social_posts', { ...p, created_by: s.email }));
    return json({ posts }, 201);
  }
  return json({ post: await repo.insert('social_posts', { ...PostInput.parse(body), created_by: s.email }) }, 201);
});
