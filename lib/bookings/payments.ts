import { z } from 'zod';
import { db } from '../db';
import { PAY_METHODS, type Appointment } from '../db/types';
import { BookingError } from './service';

/**
 * Recording how a booking was paid: cash or card in the clinic, online, or a bank transfer.
 * Staff mark it when the client pays; the revenue reports total it up by day, week, month and year.
 * Nothing here takes a payment – it records one that already happened.
 */
export const BookingPayment = z
  .object({
    method: z.enum(PAY_METHODS),
    /** What was actually paid, in cents (usually the booking's price after any discount). */
    amount_cents: z.number().int().min(0).max(1_000_000),
  })
  .strict();

const isMissingPaidColumn = (e: unknown) => /paid_cents|paid_method|paid_at|paid_by/.test(String(e)) && /PGRST204|42703|column|schema cache/i.test(String(e));

/** Mark a booking paid (or, with null, not paid after all). */
export async function setAppointmentPayment(id: string, payment: z.infer<typeof BookingPayment> | null, actor: string): Promise<Appointment | null> {
  const repo = db();
  const current = await repo.get('appointments', id);
  if (!current) return null;
  if (payment && current.status === 'cancelled') throw new BookingError(409, 'This booking is cancelled. Reinstate it first if the client paid for it.');
  const fields: Partial<Appointment> = payment
    ? { paid_cents: payment.amount_cents, paid_method: payment.method, paid_at: current.paid_at ?? new Date().toISOString(), paid_by: actor.slice(0, 200) }
    : { paid_cents: null, paid_method: null, paid_at: null, paid_by: null };
  try {
    return await repo.update('appointments', id, fields);
  } catch (e) {
    if (isMissingPaidColumn(e)) throw new BookingError(503, 'Recording payments on bookings needs one database update first. Ask Claude to apply the booking payments migration.');
    throw e;
  }
}
