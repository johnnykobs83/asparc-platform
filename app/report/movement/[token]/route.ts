import { analysisFromToken, reportData } from '@/lib/movement/service';
import { expiredPage, reportPage } from '@/lib/movement/page';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const HEADERS = { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex, nofollow', 'Referrer-Policy': 'no-referrer' };

/** The athlete's private report, from the link in their email. */
export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const token = (await params).token;
  const a = await analysisFromToken(token);
  if (!a) return new Response(expiredPage(), { status: 404, headers: HEADERS });
  return new Response(reportPage(await reportData(a, true), token), { status: 200, headers: HEADERS });
}
