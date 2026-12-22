import { db } from '../db';

/**
 * Marks an Academy enrolment paid and confirmed once its payment is in – a Stripe Payment Link
 * payment (client_reference_id = enrolment id) or a bank transfer staff have ticked off. Safe to repeat.
 * Any bank transfer still waiting for that enrolment is closed, so it can't be paid twice by mistake.
 */
export async function confirmAcademyPlace(reference: string | null, paymentRef: string, paidAt: string | null) {
  if (!reference || !/^[0-9a-f-]{36}$/i.test(reference)) return null;
  const repo = db();
  const e = await repo.get('academy_enrolments', reference).catch(() => null);
  if (!e) return null;
  const done = e.paid_at
    ? e
    : await repo.update('academy_enrolments', e.id, {
        paid_at: paidAt ?? new Date().toISOString(),
        payment_ref: paymentRef.slice(0, 200),
        // A waitlisted or cancelled enrolment stays as it is: staff sort those out (and refund if needed).
        status: e.status === 'awaiting_payment' ? 'confirmed' : e.status,
      });
  await closeOtherTransfers(e.id, paymentRef);
  return done;
}

async function closeOtherTransfers(enrolmentId: string, paymentRef: string) {
  const repo = db();
  const waiting = await repo.list('bank_transfers', { eq: { academy_enrolment_id: enrolmentId, status: 'awaiting' } }).catch(() => []);
  for (const t of waiting) {
    if (t.reference === paymentRef) continue;
    await repo.update('bank_transfers', t.id, { status: 'cancelled', note: 'Paid another way (card) – nothing to collect.' });
  }
}
