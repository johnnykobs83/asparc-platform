import { z } from 'zod';
import { db } from '../db';
import type { SiteEvent } from '../db/types';
import { SITE_EVENT_KINDS } from '../db/types';

/**
 * Anonymous website counting for the daily summary. The browser sends what happened (a page view,
 * a Book online / call / email click) plus where the visit came from; nothing that identifies a person
 * is sent or stored – no IP address, cookie, browser fingerprint or full referrer URL.
 */

export const TrackInput = z.object({
  k: z.enum(SITE_EVENT_KINDS),
  /** Page path, without query string. */
  p: z.string().trim().max(500),
  /** Referrer host only (external visits), e.g. "www.google.com". */
  r: z.string().trim().toLowerCase().max(200).optional().default(''),
  /** utm_source from the landing URL. */
  u: z.string().trim().toLowerCase().max(60).optional().default(''),
  d: z.enum(['mobile', 'tablet', 'desktop']).optional().default('desktop'),
  /** First page view of the day on this device. */
  v: z.boolean().optional().default(false),
});
export type TrackInput = z.infer<typeof TrackInput>;

const BOT_UA = /bot|crawl|spider|slurp|preview|headless|lighthouse|pingdom|uptime|monitor|facebookexternalhit|whatsapp|curl|wget|python|node-fetch|axios/i;
export const isBot = (ua: string | null) => !ua || BOT_UA.test(ua);

/** Paths that aren't the public website, or that carry private tokens. */
export function cleanPath(p: string): string | null {
  const path = (p.split(/[?#]/)[0] || '/').replace(/\/{2,}/g, '/').slice(0, 200);
  if (!path.startsWith('/')) return null;
  if (/^\/(admin|api|_next|report|unsubscribe)(\/|$)/.test(path)) return null;
  // Members' own pages: count them under one name, never per person.
  if (path.startsWith('/members')) return '/members';
  return path;
}

const SOURCE_RULES: [RegExp, string][] = [
  [/(^|\.)google\./, 'Google'],
  [/(^|\.)bing\.com$/, 'Bing'],
  [/(^|\.)(duckduckgo\.com|search\.yahoo\.com|ecosia\.org)$/, 'Other search'],
  [/(^|\.)instagram\.com$/, 'Instagram'],
  [/(^|\.)(facebook\.com|fb\.com|m\.facebook\.com|l\.facebook\.com|lm\.facebook\.com)$/, 'Facebook'],
  [/(^|\.)(tiktok\.com)$/, 'TikTok'],
  [/(^|\.)(linkedin\.com|lnkd\.in)$/, 'LinkedIn'],
  [/(^|\.)(t\.co|twitter\.com|x\.com)$/, 'X'],
  [/(^|\.)(youtube\.com|youtu\.be)$/, 'YouTube'],
  [/(mail\.|outlook\.|gmail\.)/, 'Email'],
];
const UTM_NAMES: Record<string, string> = {
  google: 'Google', gbp: 'Google Business Profile', 'google-business': 'Google Business Profile', instagram: 'Instagram', ig: 'Instagram',
  facebook: 'Facebook', fb: 'Facebook', meta: 'Facebook', email: 'Email', newsletter: 'Email', tiktok: 'TikTok', linkedin: 'LinkedIn',
  qr: 'QR code', flyer: 'Flyer / QR', print: 'Flyer / QR', sms: 'SMS',
};

/** Where a visit came from: its utm_source if tagged, else the referring site, else Direct. */
export function classifySource(utm: string, referrerHost: string, ownHost = 'asparc.com.au'): string {
  const u = utm.trim().toLowerCase();
  if (u) {
    if (u.startsWith('asparc-')) return 'ASPARC app & reports';
    return UTM_NAMES[u] ?? (u.charAt(0).toUpperCase() + u.slice(1)).slice(0, 40);
  }
  const host = referrerHost.replace(/^www\./, '');
  if (!host || host === ownHost.replace(/^www\./, '') || host.endsWith(`.${ownHost}`)) return 'Direct';
  for (const [re, name] of SOURCE_RULES) if (re.test(host)) return name;
  return host.slice(0, 40);
}

export async function recordSiteEvent(input: TrackInput): Promise<boolean> {
  const path = cleanPath(input.p);
  if (!path) return false;
  await db().insert('site_events', {
    kind: input.k,
    path,
    source: classifySource(input.u, input.r),
    device: input.d,
    visitor: input.k === 'view' && input.v,
  });
  return true;
}

export interface WebsiteStats {
  visitors: number;
  pageViews: number;
  bookClicks: number;
  bookingPageViews: number;
  callClicks: number;
  emailClicks: number;
  linkClicks: number;
  mobileShare: number | null;
  topPages: { path: string; views: number }[];
  sources: { label: string; visitors: number }[];
  links: { slug: string; clicks: number }[];
}

/** Totals for a time range (the daily summary uses one Melbourne day). */
export async function websiteStats(start: string, end: string): Promise<WebsiteStats> {
  const events = (await db().list('site_events', { since: start, until: end, limit: 20000 }).catch(() => [])) as SiteEvent[];
  const views = events.filter((e) => e.kind === 'view');
  const visits = views.filter((e) => e.visitor);
  const count = <T,>(xs: T[], key: (x: T) => string) => [...xs.reduce((m, x) => m.set(key(x), (m.get(key(x)) ?? 0) + 1), new Map<string, number>())].sort((a, b) => b[1] - a[1]);
  return {
    visitors: visits.length,
    pageViews: views.length,
    bookClicks: events.filter((e) => e.kind === 'book_click').length,
    bookingPageViews: views.filter((e) => e.path === '/book' || e.path.startsWith('/book/')).length,
    callClicks: events.filter((e) => e.kind === 'call_click').length,
    emailClicks: events.filter((e) => e.kind === 'email_click').length,
    linkClicks: events.filter((e) => e.kind === 'link_click').length,
    mobileShare: visits.length ? Math.round((visits.filter((e) => e.device !== 'desktop').length / visits.length) * 100) : null,
    topPages: count(views, (e) => e.path).slice(0, 6).map(([path, n]) => ({ path, views: n })),
    sources: count(visits, (e) => e.source).slice(0, 6).map(([label, n]) => ({ label, visitors: n })),
    links: count(events.filter((e) => e.kind === 'link_click'), (e) => e.path.replace(/^\/go\//, '')).slice(0, 6).map(([slug, n]) => ({ slug, clicks: n })),
  };
}

export const PAGE_NAMES: Record<string, string> = {
  '/': 'Home', '/book': 'Book online', '/clinic': 'Clinic', '/about': 'About', '/contact': 'Contact', '/performance-academy': 'Academy',
  '/sports-performance': 'Sports performance', '/rehabilitation': 'Rehabilitation', '/recovery-remedial-massage': 'Remedial massage',
  '/performance-testing': 'Performance testing', '/club-performance-services': 'Club services', '/consulting': 'Consulting', '/members': 'Members area',
};
export const pageName = (path: string) => PAGE_NAMES[path] ?? path;
