import { TrackInput, isBot, recordSiteEvent } from '@/lib/analytics/site';
import { clientIp } from '@/lib/http/respond';
import { rateLimit } from '@/lib/security/ratelimit';

export const dynamic = 'force-dynamic';

const done = () => new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store' } });

/**
 * Anonymous website counter (page views and Book online / call / email clicks) for the daily summary.
 * Sent with navigator.sendBeacon, so the body arrives as text. Always answers 204 and never stores
 * the IP address (it is only used, in memory, to stop one device flooding the counter).
 */
export async function POST(req: Request) {
  try {
    if (isBot(req.headers.get('user-agent'))) return done();
    if (!rateLimit(`t:${clientIp(req)}`, 120, 10 * 60_000).ok) return done();
    const raw = await req.text();
    if (raw.length > 2000) return done();
    const input = TrackInput.safeParse(JSON.parse(raw));
    if (input.success) await recordSiteEvent(input.data);
  } catch {
    // Counting must never break the website.
  }
  return done();
}
