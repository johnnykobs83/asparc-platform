import { expiredPage, reportPage } from '@/lib/performance/page';
import { reportData, reportFromToken } from '@/lib/performance/service';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const HEADERS = { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex, nofollow', 'Referrer-Policy': 'no-referrer' };

/** The athlete's private performance testing report, from the link in their email. */
export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const token = (await params).token;
  const r = await reportFromToken(token);
  if (!r) return new Response(expiredPage(), { status: 404, headers: HEADERS });
  return new Response(reportPage(await reportData(r, true), token), { status: 200, headers: HEADERS });
}
