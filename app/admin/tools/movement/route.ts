import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { can } from '@/lib/auth/rbac';
import { readCookie, SESSION_COOKIE, verifySession } from '@/lib/auth/session';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * Movement Analysis: a phone-first tool for staff. The video is analysed in the
 * browser (Google MediaPipe pose estimation loaded from its CDN), so client
 * footage never reaches our servers. The page lives in /staff-content, outside
 * /public, and is only served to a signed-in staff member.
 */
export async function GET(req: Request) {
  const session = await verifySession(readCookie(req, SESSION_COOKIE)).catch(() => null);
  if (!session || !can(session.role, 'movement:use')) {
    const url = new URL(req.url);
    const to = new URL('/admin/login', url);
    to.searchParams.set('next', url.pathname);
    return new Response(null, { status: 307, headers: { Location: to.pathname + to.search, 'Cache-Control': 'no-store' } });
  }
  const html = await readFile(path.join(process.cwd(), 'staff-content', 'movement.html'), 'utf8');
  return new Response(html, {
    status: 200,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'private, no-store',
      'X-Robots-Tag': 'noindex, nofollow',
      // Camera access for recording, nothing else.
      'Permissions-Policy': 'camera=(self), microphone=(), geolocation=()',
    },
  });
}
