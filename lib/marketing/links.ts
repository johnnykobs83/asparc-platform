import { z } from 'zod';
import { db } from '../db';
import type { MarketingLink } from '../db/types';
import { LINK_CHANNELS, type LinkChannel } from './attribution';

/** Internal pages only, so a tracked link can never be turned into an open redirect. */
const Destination = z
  .string()
  .trim()
  .max(300)
  .refine((v) => /^\/(?!\/)[^\s\\]*$/.test(v), 'Use a page on this website, starting with / (for example /book)');

export const LinkInput = z.object({
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9-]{2,40}$/, 'Use 2–40 lower-case letters, numbers or dashes'),
  name: z.string().trim().min(2, 'Give it a name').max(120),
  channel: z.enum(Object.keys(LINK_CHANNELS) as [LinkChannel, ...LinkChannel[]]),
  campaign: z
    .string()
    .trim()
    .max(80)
    .optional()
    .nullable()
    .transform((v) => (v ? v.toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-|-$/g, '') || null : null)),
  destination: Destination,
  active: z.boolean().optional(),
});

/** Where /go/<slug> sends people: the page, tagged so the visit is counted under the right channel. */
export function taggedDestination(link: Pick<MarketingLink, 'slug' | 'channel' | 'campaign' | 'destination'>, siteUrl: string): URL {
  const url = new URL(link.destination, `${siteUrl}/`);
  const ch = LINK_CHANNELS[link.channel as LinkChannel] ?? LINK_CHANNELS.other;
  url.searchParams.set('utm_source', ch.source);
  url.searchParams.set('utm_medium', ch.medium);
  if (link.campaign) url.searchParams.set('utm_campaign', link.campaign);
  url.searchParams.set('asparc_link', link.slug);
  return url;
}

/** Counts a click. Returns null for an unknown or switched-off link. */
export async function recordClick(slug: string): Promise<MarketingLink | null> {
  if (!/^[a-z0-9-]{2,40}$/.test(slug)) return null;
  const repo = db();
  const link = await repo.findOne('marketing_links', { slug });
  if (!link || !link.active) return null;
  await repo.update('marketing_links', link.id, { clicks: (link.clicks ?? 0) + 1, last_clicked_at: new Date().toISOString() });
  return link;
}

/** Links suggested for the Bundoora launch (made when Johnny clicks "Add starter links"). */
export const STARTER_LINKS: z.input<typeof LinkInput>[] = [
  { slug: 'gbp', name: 'Google Business Profile – website button', channel: 'google_business', campaign: 'bundoora-launch', destination: '/' },
  { slug: 'gbp-book', name: 'Google Business Profile – booking button', channel: 'google_business', campaign: 'bundoora-launch', destination: '/book' },
  { slug: 'ig', name: 'Instagram bio link', channel: 'instagram', campaign: 'bundoora-launch', destination: '/' },
  { slug: 'ig-6week', name: 'Instagram – 6-Week Program posts', channel: 'instagram', campaign: 'bundoora-launch', destination: '/sports-performance#special' },
  { slug: 'fb', name: 'Facebook Page link', channel: 'facebook', campaign: 'bundoora-launch', destination: '/' },
  { slug: 'flyer', name: 'Flyer QR code – clubs and schools', channel: 'flyer_qr', campaign: 'bundoora-launch', destination: '/book' },
  { slug: 'news', name: 'News email – book now button', channel: 'email', campaign: 'bundoora-launch', destination: '/book' },
];
