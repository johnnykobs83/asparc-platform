import { db } from '../db';
import type { Member } from '../db/types';
import { reportLink as movementLink } from '../movement/service';
import { reportLink as perfLink } from '../performance/service';

/**
 * A member's own testing and movement reports (matched through their linked client record),
 * so the ASPARC app holds training, testing and every report in one place.
 */
export interface MemberReport {
  kind: 'performance' | 'movement';
  title: string;
  date: string;
  url: string | null;
}

export async function memberReports(m: Pick<Member, 'customer_id'>): Promise<MemberReport[]> {
  if (!m.customer_id) return [];
  const repo = db();
  const now = Date.now();
  const live = (r: { share_nonce: string | null; share_expires_at: string | null }) => !!r.share_nonce && (!r.share_expires_at || Date.parse(r.share_expires_at) > now);
  const [perf, move] = await Promise.all([
    repo.list('perf_reports', { eq: { customer_id: m.customer_id }, limit: 100 }).catch(() => []),
    repo.list('movement_reports', { eq: { customer_id: m.customer_id }, limit: 100 }).catch(() => []),
  ]);
  const out: MemberReport[] = [
    ...perf.filter((r) => r.status === 'ready').map((r) => ({ kind: 'performance' as const, title: 'Performance testing report', date: r.created_at, url: live(r) ? perfLink(r) : null })),
    ...move.filter((r) => r.status === 'ready').map((r) => ({ kind: 'movement' as const, title: 'Movement analysis report', date: r.created_at, url: live(r) ? movementLink(r) : null })),
  ];
  return out.sort((a, b) => b.date.localeCompare(a.date));
}
