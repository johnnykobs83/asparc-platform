import { db } from '@/lib/db';
import { error, handler, json, readJson, requireAdmin } from '@/lib/http/respond';
import { LinkInput, STARTER_LINKS } from '@/lib/marketing/links';

export const dynamic = 'force-dynamic';

/** Adds a tracked link, or { starter: true } adds the suggested launch links that don't exist yet. */
export const POST = handler(async (req) => {
  const s = await requireAdmin(req, 'marketing:manage');
  const body = await readJson<Record<string, unknown>>(req);
  const repo = db();
  if (body.starter === true) {
    const added = [];
    for (const l of STARTER_LINKS) {
      if (await repo.findOne('marketing_links', { slug: l.slug })) continue;
      added.push(await repo.insert('marketing_links', { ...LinkInput.parse(l), created_by: s.email }));
    }
    return json({ links: added }, 201);
  }
  const input = LinkInput.parse(body);
  if (await repo.findOne('marketing_links', { slug: input.slug })) return error('That link name is already used', 409, { fields: { slug: 'Already used – choose another' } });
  return json({ link: await repo.insert('marketing_links', { ...input, created_by: s.email }) }, 201);
});
