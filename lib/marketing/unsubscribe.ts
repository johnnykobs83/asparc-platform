import { createHmac, timingSafeEqual } from 'node:crypto';

/**
 * Unsubscribe links. The token names the customer and the kind of email, signed with
 * SESSION_SECRET, so a link only ever works for the person it was sent to.
 *   marketing – ASPARC news emails (sets consent_marketing off)
 *   reviews   – review requests after a visit
 */
export type UnsubKind = 'marketing' | 'reviews';

function sig(kind: UnsubKind, customerId: string): string {
  const secret = process.env.SESSION_SECRET ?? '';
  if (secret.length < 32) throw new Error('SESSION_SECRET must be set to at least 32 characters.');
  return createHmac('sha256', secret).update(`unsubscribe:${kind}:${customerId}`).digest('base64url').slice(0, 32);
}

export const unsubscribeToken = (kind: UnsubKind, customerId: string) => `${kind === 'marketing' ? 'm' : 'r'}.${customerId}.${sig(kind, customerId)}`;

export function verifyUnsubscribeToken(token: string | null | undefined): { kind: UnsubKind; customerId: string } | null {
  if (!token || token.length > 120) return null;
  const [k, id, s] = token.split('.');
  const kind: UnsubKind | null = k === 'm' ? 'marketing' : k === 'r' ? 'reviews' : null;
  if (!kind || !id || !s || !/^[0-9a-f-]{36}$/i.test(id)) return null;
  const want = Buffer.from(sig(kind, id));
  const got = Buffer.from(s);
  return want.length === got.length && timingSafeEqual(want, got) ? { kind, customerId: id } : null;
}

/** The page link plus the one-click headers mail apps use for their own "Unsubscribe" button. */
export function unsubscribeLinks(siteUrl: string, kind: UnsubKind, customerId: string) {
  const t = encodeURIComponent(unsubscribeToken(kind, customerId));
  const page = `${siteUrl}/unsubscribe?t=${t}`;
  return {
    page,
    headers: {
      'List-Unsubscribe': `<${siteUrl}/api/unsubscribe?t=${t}>`,
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
    },
  };
}
