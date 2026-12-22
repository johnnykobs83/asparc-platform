import { z } from 'zod';
import { BookingError, moveAppointment, setAppointmentPrice, updateAppointmentStatus } from '@/lib/bookings/service';
import { BookingPayment, setAppointmentPayment } from '@/lib/bookings/payments';
import { cancelSeriesFrom, emailCustomerAboutBooking, type CustomerEmailStatus } from '@/lib/bookings/staff';
import { db } from '@/lib/db';
import type { Appointment } from '@/lib/db/types';
import { error, handler, json, readJson, requireAdmin } from '@/lib/http/respond';

export const dynamic = 'force-dynamic';

/** One change per request: a status, a move to a new day/time, or a price adjustment. */
const Patch = z
  .object({
    status: z.enum(['confirmed', 'cancelled', 'completed', 'no_show']).optional(),
    cancel_reason: z.string().trim().max(500).nullable().optional(),
    /** With status 'cancelled': 'following' also cancels every later booking in the same repeating booking. */
    scope: z.enum(['one', 'following']).optional(),
    /** New start in Melbourne local time: a calendar date and minutes from midnight. */
    move: z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), minutes: z.number().int().min(0).max(1435) }).strict().optional(),
    /** Price charged after a discount or adjustment, in cents. null restores the list price. */
    price: z.object({ final_price_cents: z.number().int().min(0).max(1_000_000).nullable(), note: z.string().trim().max(300).nullable().optional() }).strict().optional(),
    /** How the client paid (cash, card, online, bank transfer) and how much. null = not paid after all. */
    payment: BookingPayment.nullable().optional(),
  })
  .strict()
  .refine((v) => [v.status, v.move, v.price, v.payment].filter((x) => x !== undefined).length === 1, 'Send exactly one of status, move, price or payment')
  .refine((v) => v.scope !== 'following' || v.status === 'cancelled', 'Only cancelling can apply to later bookings');

export const PATCH = handler(async (req, { params }: { params: Promise<{ id: string }> }) => {
  const session = await requireAdmin(req, 'bookings:write');
  const p = Patch.parse(await readJson(req));
  const id = (await params).id;
  try {
    const before = await db().get('appointments', id);
    if (!before) return error('Appointment not found', 404);
    if (p.scope === 'following') {
      const r = await cancelSeriesFrom(id, p.cancel_reason ?? null);
      return json({ appointment: r.cancelled[0] ?? before, cancelled: r.cancelled.length, customer_email: r.customerEmail });
    }
    let updated: Appointment | null;
    // The customer is emailed when their booking is moved, cancelled or re-priced.
    let customerEmail: CustomerEmailStatus | null = null;
    if (p.payment !== undefined) {
      // Recording a payment doesn't email the client.
      updated = await setAppointmentPayment(id, p.payment, session.email);
    } else if (p.move) {
      updated = await moveAppointment(id, p.move.date, p.move.minutes);
      if (updated && updated.starts_at !== before.starts_at) customerEmail = await emailCustomerAboutBooking('moved', updated, { previousStart: before.starts_at });
    } else if (p.price) {
      updated = await setAppointmentPrice(id, p.price.final_price_cents, p.price.note ?? null);
      const was = before.final_price_cents ?? before.price_cents ?? null;
      const now = updated ? (updated.final_price_cents ?? updated.price_cents ?? null) : null;
      if (updated && was !== now) customerEmail = await emailCustomerAboutBooking('price', updated);
    } else {
      updated = await updateAppointmentStatus(id, p.status!, p.cancel_reason);
      if (updated && p.status === 'cancelled' && before.status !== 'cancelled') customerEmail = await emailCustomerAboutBooking('cancelled', updated);
      if (updated && p.status === 'confirmed' && before.status === 'cancelled') customerEmail = await emailCustomerAboutBooking('confirmed', updated);
    }
    return updated ? json({ appointment: updated, customer_email: customerEmail }) : error('Appointment not found', 404);
  } catch (e) {
    if (e instanceof BookingError) return error(e.message, e.status, e.fields ? { fields: e.fields } : {});
    throw e;
  }
});
