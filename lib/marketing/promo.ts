import { z } from 'zod';
import { db } from '../db';
import type { PromoCode, Service } from '../db/types';
import { melbourneDate } from '../time/melbourne';

export const normaliseCode = (v: string) => v.trim().toUpperCase().replace(/\s+/g, '');

const ymd = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a date')
  .optional()
  .nullable()
  .transform((v) => v || null);

export const PromoInput = z
  .object({
    code: z
      .string()
      .transform(normaliseCode)
      .pipe(z.string().regex(/^[A-Z0-9-]{3,24}$/, 'Use 3–24 letters, numbers or dashes')),
    description: z.string().trim().min(2, 'Describe the offer').max(200),
    discount_type: z.enum(['percent', 'amount']),
    /** Percent (1–100) or cents. */
    discount_value: z.number().int().positive(),
    service_slugs: z.array(z.string().regex(/^[a-z0-9-]{2,60}$/)).max(40).default([]),
    starts_on: ymd,
    ends_on: ymd,
    max_uses: z.number().int().positive().max(100000).nullable().optional(),
    first_visit_only: z.boolean().default(false),
    show_on_site: z.boolean().default(false),
    campaign: z.string().trim().max(80).nullable().optional().transform((v) => v || null),
    active: z.boolean().optional(),
  })
  .superRefine((v, ctx) => {
    if (v.discount_type === 'percent' && v.discount_value > 100) ctx.addIssue({ code: 'custom', path: ['discount_value'], message: 'A percentage can be at most 100' });
    if (v.starts_on && v.ends_on && v.ends_on < v.starts_on) ctx.addIssue({ code: 'custom', path: ['ends_on'], message: 'The end date is before the start date' });
  });

const money = (cents: number) => `$${cents % 100 ? (cents / 100).toFixed(2) : cents / 100}`;

/** "$20 off" / "15% off". */
export const discountText = (p: Pick<PromoCode, 'discount_type' | 'discount_value'>) =>
  p.discount_type === 'percent' ? `${p.discount_value}% off` : `${money(p.discount_value)} off`;

export function applyDiscount(listCents: number, p: Pick<PromoCode, 'discount_type' | 'discount_value'>): number {
  const off = p.discount_type === 'percent' ? Math.round((listCents * p.discount_value) / 100) : p.discount_value;
  return Math.max(0, listCents - off);
}

export type PromoCheck =
  | { ok: true; promo: PromoCode; listCents: number; finalCents: number; note: string }
  | { ok: false; message: string };

/**
 * Checks a code for one service (and, for first-visit offers, the person's email).
 * The same check runs when the booking is saved, so the browser's answer is never trusted.
 */
export async function checkPromo(
  rawCode: string,
  service: Pick<Service, 'slug' | 'price_cents' | 'price_status'>,
  email: string | null,
  now = new Date(),
): Promise<PromoCheck> {
  const code = normaliseCode(rawCode || '');
  if (!/^[A-Z0-9-]{3,24}$/.test(code)) return { ok: false, message: 'That code isn’t valid.' };
  const repo = db();
  const promo = await repo.findOne('promo_codes', { code });
  if (!promo || !promo.active) return { ok: false, message: 'That code isn’t valid.' };
  const today = melbourneDate(now);
  if (promo.starts_on && today < promo.starts_on) return { ok: false, message: 'That code isn’t active yet.' };
  if (promo.ends_on && today > promo.ends_on) return { ok: false, message: 'That code has expired.' };
  if (promo.max_uses != null && promo.uses >= promo.max_uses) return { ok: false, message: 'That offer has been fully claimed.' };
  const slugs = Array.isArray(promo.service_slugs) ? promo.service_slugs : [];
  if (slugs.length && !slugs.includes(service.slug)) return { ok: false, message: 'That code doesn’t apply to this service.' };
  if (service.price_status === 'on_enquiry' || service.price_cents == null) return { ok: false, message: 'That code can’t be used on a service priced on enquiry.' };
  if (promo.first_visit_only && email) {
    const customer = await repo.findOne('customers', { email: email.trim().toLowerCase() });
    if (customer) {
      const past = await repo.list('appointments', { eq: { customer_id: customer.id }, limit: 50 });
      if (past.some((a) => a.status !== 'cancelled')) return { ok: false, message: 'That offer is for first visits only.' };
    }
  }
  const finalCents = applyDiscount(service.price_cents, promo);
  return { ok: true, promo, listCents: service.price_cents, finalCents, note: `Code ${promo.code}: ${discountText(promo)} (${promo.description})`.slice(0, 200) };
}

/** Counts a use once the booking is saved. */
export async function redeemPromo(promo: PromoCode): Promise<void> {
  const fresh = (await db().get('promo_codes', promo.id)) ?? promo;
  await db().update('promo_codes', promo.id, { uses: (fresh.uses ?? 0) + 1 });
}
