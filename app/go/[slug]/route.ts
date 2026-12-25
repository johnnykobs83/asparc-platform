import { env } from '@/lib/config/env';
import { attributionCookie, fromLandingUrl } from '@/lib/marketing/attribution';
import { recordClick, taggedDestination } from '@/lib/marketing/links';
import { isBot, recordSiteEvent } from '@/lib/analytics/site';

export const dynamic = 'force-dynamic';

/**
 * Tracked links: asparc.com.au/go/<slug> → the page, tagged with the link's channel.
 * Counts the click and starts the 30-day attribution cookie. Unknown links go to the home page.
 * Never fails loudly – a printed QR code should always land somewhere useful.
 */
export async function GET(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const site = env.siteUrl;
  try {
    const link = await recordClick(slug.toLowerCase());
    if (link) {
      const ua = req.headers.get('user-agent');
      if (!isBot(ua)) await recordSiteEvent({ k: 'link_click', p: `/go/${link.slug}`, r: '', u: link.channel ?? '', d: /Mobi|Android|iPhone/i.test(ua ?? '') ? 'mobile' : 'desktop', v: false }).catch(() => false);
      const dest = taggedDestination(link, site);
      const a = fromLandingUrl(dest);
      const headers: Record<string, string> = { Location: dest.pathname + dest.search + dest.hash, 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' };
      if (a) headers['Set-Cookie'] = attributionCookie(a, site.startsWith('https://'));
      return new Response(null, { status: 302, headers });
    }
  } catch (e) {
    console.error('[go]', slug, e);
  }
  return new Response(null, { status: 302, headers: { Location: '/', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' } });
}
