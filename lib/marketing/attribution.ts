import type { Attribution } from '../db/types';

/**
 * Where visitors come from. A first-party cookie holds the last campaign touch for
 * 30 days; enquiries and online bookings copy it onto the lead / appointment so
 * Dashboard → Marketing → Results can count them by channel.
 * The cookie holds no personal information, only the campaign tags.
 */
export const ATTR_COOKIE = 'asparc_src';
export const ATTR_DAYS = 30;

/** Channels a tracked link can be made for, with the UTM tags it adds. */
export const LINK_CHANNELS = {
  google_business: { label: 'Google Business Profile', source: 'google', medium: 'business_profile' },
  google_ads: { label: 'Google Ads', source: 'google', medium: 'cpc' },
  instagram: { label: 'Instagram (organic)', source: 'instagram', medium: 'social' },
  instagram_ads: { label: 'Instagram / Meta ads', source: 'instagram', medium: 'paid_social' },
  facebook: { label: 'Facebook (organic)', source: 'facebook', medium: 'social' },
  facebook_ads: { label: 'Facebook / Meta ads', source: 'facebook', medium: 'paid_social' },
  email: { label: 'ASPARC news email', source: 'newsletter', medium: 'email' },
  flyer_qr: { label: 'Flyer / QR code', source: 'flyer', medium: 'qr' },
  partner: { label: 'Club, school or partner', source: 'partner', medium: 'referral' },
  other: { label: 'Other', source: 'other', medium: 'other' },
} as const;
export type LinkChannel = keyof typeof LINK_CHANNELS;
export const isLinkChannel = (v: unknown): v is LinkChannel => typeof v === 'string' && v in LINK_CHANNELS;

const clean = (v: unknown, max = 80): string | null => {
  if (typeof v !== 'string') return null;
  const s = v.trim().toLowerCase().replace(/[^a-z0-9._\-+ ]/g, '').slice(0, max);
  return s || null;
};

/** Builds an attribution record from the landing URL's tags (null when there are none). */
export function fromLandingUrl(url: URL, now = new Date()): Attribution | null {
  const p = url.searchParams;
  const click = p.get('gclid') ? 'gclid' : p.get('fbclid') ? 'fbclid' : null;
  const source = clean(p.get('utm_source')) ?? (click === 'gclid' ? 'google' : click === 'fbclid' ? 'meta' : null);
  if (!source) return null;
  return {
    source,
    medium: clean(p.get('utm_medium')) ?? (click === 'gclid' ? 'cpc' : click === 'fbclid' ? 'paid_social' : null),
    campaign: clean(p.get('utm_campaign')),
    link: clean(p.get('asparc_link'), 40),
    click,
    landing: url.pathname.slice(0, 120),
    at: now.toISOString(),
  };
}

/** Encodes for the cookie (URI-encoded JSON, well under 4 KB). */
export const encodeAttribution = (a: Attribution) => encodeURIComponent(JSON.stringify(a));

/** Reads and validates the cookie value. Anything odd is ignored rather than trusted. */
export function decodeAttribution(raw: string | null | undefined, now = Date.now()): Attribution | null {
  if (!raw || raw.length > 1500) return null;
  try {
    const v = JSON.parse(decodeURIComponent(raw)) as Record<string, unknown>;
    const source = clean(v.source);
    const at = typeof v.at === 'string' && !Number.isNaN(Date.parse(v.at)) ? new Date(v.at).toISOString() : null;
    if (!source || !at) return null;
    if (now - Date.parse(at) > ATTR_DAYS * 86400_000 || Date.parse(at) > now + 3600_000) return null;
    return {
      source,
      medium: clean(v.medium),
      campaign: clean(v.campaign),
      link: clean(v.link, 40),
      click: v.click === 'gclid' || v.click === 'fbclid' ? v.click : null,
      landing: typeof v.landing === 'string' && v.landing.startsWith('/') ? v.landing.slice(0, 120) : null,
      at,
    };
  } catch {
    return null;
  }
}

export function readAttribution(req: Request): Attribution | null {
  const cookie = req.headers.get('cookie') ?? '';
  const m = cookie.match(new RegExp(`(?:^|;\\s*)${ATTR_COOKIE}=([^;]*)`));
  return decodeAttribution(m?.[1]);
}

export const attributionCookie = (a: Attribution, secure: boolean) =>
  `${ATTR_COOKIE}=${encodeAttribution(a)}; Path=/; Max-Age=${ATTR_DAYS * 86400}; SameSite=Lax${secure ? '; Secure' : ''}`;

/** The channel a lead or booking is counted under in Results. */
export function channelOf(a: Attribution | null | undefined, linkChannels: Record<string, string> = {}): string {
  if (!a) return 'Direct / not tracked';
  if (a.link && linkChannels[a.link] && isLinkChannel(linkChannels[a.link])) return LINK_CHANNELS[linkChannels[a.link] as LinkChannel].label;
  if (a.click === 'gclid') return LINK_CHANNELS.google_ads.label;
  if (a.click === 'fbclid') return 'Facebook / Meta ads';
  const hit = Object.values(LINK_CHANNELS).find((c) => c.source === a.source && c.medium === a.medium);
  if (hit) return hit.label;
  if (a.source === 'google') return a.medium === 'cpc' ? LINK_CHANNELS.google_ads.label : 'Google';
  return a.source.replace(/^\w/, (c) => c.toUpperCase());
}
