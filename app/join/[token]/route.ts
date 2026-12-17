import { joinPage } from '@/lib/performance/page';
import { teamFromToken } from '@/lib/performance/service';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const HEADERS = { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex, nofollow', 'Referrer-Policy': 'no-referrer' };

/** A team's sign-up page: athletes (or a parent) add their own details. */
export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const token = (await params).token;
  const team = await teamFromToken(token);
  return new Response(joinPage(team, token), { status: team ? 200 : 404, headers: HEADERS });
}
