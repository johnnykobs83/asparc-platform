import { db } from '../db';
import type { Service } from '../db/types';
import { discountText } from '../marketing/promo';
import { melbourneDate } from '../time/melbourne';

/**
 * Live, true numbers for the website – never invented, never padded.
 *  spots: "first N athletes" offers count real claims (paid 6-Week Programs; Academy places
 *         reserved or confirmed on the 1-a-week package), so "7 of 10 left" is always real.
 *  offer: the newest offer code marked "Show on website" that is valid today and not used up.
 */
export interface Spots { limit: number; claimed: number; left: number }
export interface SiteOffer { code: string; text: string; description: string; ends_on: string | null; first_visit_only: boolean; services: string[] }

export const firstNLimit = (terms: string | null | undefined): number | null => {
  const m = terms?.match(/first (\d+) (athletes|clients|people|spots)/i);
  return m ? Number(m[1]) : null;
};

async function claimed(s: Service): Promise<number> {
  const repo = db();
  if (s.category === 'academy') {
    const pkg = s.slug === 'performance-academy' ? 'term_1x' : s.slug === 'academy-term-2x' ? 'term_2x' : s.slug === 'academy-annual' ? 'annual' : null;
    if (!pkg) return 0;
    const rows = await repo.list('academy_enrolments', { eq: { package: pkg }, limit: 5000 });
    return rows.filter((r) => r.status === 'confirmed' || r.status === 'awaiting_payment').length;
  }
  const paid = await repo.list('payments', { eq: { service_slug: s.slug }, limit: 5000 }).catch(() => []);
  return paid.filter((p) => p.status === 'succeeded' && (p.refunded_cents ?? 0) < p.amount_cents).length;
}

export async function offerSpots(services: Service[]): Promise<Record<string, Spots>> {
  const out: Record<string, Spots> = {};
  for (const s of services) {
    const limit = firstNLimit(s.offer_terms);
    if (!limit) continue;
    try {
      const c = await claimed(s);
      out[s.slug] = { limit, claimed: Math.min(c, limit), left: Math.max(0, limit - c) };
    } catch {
      /* no count → no claim on the page */
    }
  }
  return out;
}

export async function siteOffer(services: Service[], now = new Date()): Promise<SiteOffer | null> {
  const today = melbourneDate(now);
  let codes;
  try {
    codes = await db().list('promo_codes', { orderBy: 'created_at', ascending: false, limit: 200 });
  } catch {
    return null; // before the marketing tables exist
  }
  const c = codes.find((x) => x.active && x.show_on_site && (!x.starts_on || x.starts_on <= today) && (!x.ends_on || x.ends_on >= today) && (x.max_uses == null || x.uses < x.max_uses));
  if (!c) return null;
  const slugs = Array.isArray(c.service_slugs) ? c.service_slugs : [];
  return {
    code: c.code,
    text: discountText(c),
    description: c.description,
    ends_on: c.ends_on,
    first_visit_only: c.first_visit_only,
    services: slugs.map((slug) => services.find((s) => s.slug === slug)?.name ?? '').filter(Boolean),
  };
}
