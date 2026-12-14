import { clientIp, error, handler, json } from '@/lib/http/respond';
import { applyUnsubscribe } from '@/lib/marketing/unsubscribe-apply';
import { rateLimit } from '@/lib/security/ratelimit';

export const dynamic = 'force-dynamic';

/**
 * Unsubscribe. Three callers:
 *  - mail apps' one-click button (RFC 8058): POST ?t=… with body "List-Unsubscribe=One-Click"
 *  - the /unsubscribe page's button: a form POST with field t → redirected back to the page
 *  - fetch with JSON { t }
 * Never on GET, so link scanners in mail systems can't unsubscribe people by accident.
 */
export const POST = handler(async (req) => {
  if (!rateLimit(`unsub:${clientIp(req)}`, 30, 10 * 60_000).ok) return error('Too many requests', 429);
  const url = new URL(req.url);
  const type = req.headers.get('content-type') ?? '';
  let token = url.searchParams.get('t');
  let fromPage = false;
  if (type.includes('application/x-www-form-urlencoded') || type.includes('multipart/form-data')) {
    const form = await req.formData().catch(() => null);
    const t = form?.get('t');
    if (typeof t === 'string' && t) {
      token = t;
      fromPage = true;
    }
  } else if (type.includes('application/json')) {
    const body = (await req.json().catch(() => ({}))) as { t?: unknown };
    if (typeof body.t === 'string') token = body.t;
  }
  const r = await applyUnsubscribe(token);
  if (fromPage) {
    const back = new URL('/unsubscribe', url);
    back.searchParams.set(r.ok ? 'done' : 'invalid', r.kind ?? '1');
    return new Response(null, { status: 303, headers: { Location: back.pathname + back.search, 'Cache-Control': 'no-store' } });
  }
  return r.ok ? json({ ok: true, kind: r.kind }) : error('This unsubscribe link isn’t valid.', 400);
});
