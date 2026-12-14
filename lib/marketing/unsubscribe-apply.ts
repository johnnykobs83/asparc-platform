import { db } from '../db';
import { verifyUnsubscribeToken, type UnsubKind } from './unsubscribe';

/** Applies an unsubscribe link. Takes effect straight away (the Spam Act allows 5 working days; we don't wait). */
export async function applyUnsubscribe(token: string | null | undefined): Promise<{ ok: boolean; kind?: UnsubKind }> {
  const t = verifyUnsubscribeToken(token);
  if (!t) return { ok: false };
  const repo = db();
  const c = await repo.get('customers', t.customerId);
  if (!c) return { ok: true, kind: t.kind }; // record removed – nothing left to send to
  if (t.kind === 'marketing') {
    if (c.consent_marketing || !c.marketing_unsubscribed_at) await repo.update('customers', c.id, { consent_marketing: false, marketing_unsubscribed_at: new Date().toISOString() });
  } else if (!c.review_opt_out) {
    await repo.update('customers', c.id, { review_opt_out: true });
  }
  return { ok: true, kind: t.kind };
}
