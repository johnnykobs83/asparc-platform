import { db } from '../db';
import { channelOf } from './attribution';

/** The launch plan's six-week targets (ASPARC Clinic Launch Campaign – Bundoora). */
export const LAUNCH_TARGETS = { reviews: 15, enquiries_and_bookings: 60, first_sessions: 25, email_optins: 150 };

/** Marketing → Results: what each channel brought in over the last `days` days. */
export async function marketingResults(days = 30, now = Date.now()) {
  const repo = db();
  const since = new Date(now - days * 86400_000).toISOString();
  const links = await repo.list('marketing_links', { limit: 500 });
  const linkChannels = Object.fromEntries(links.map((l) => [l.slug, l.channel]));
  const leads = await repo.list('leads', { since, limit: 5000 });
  const appts = (await repo.list('appointments', { since, limit: 5000 })).filter((a) => a.source === 'website');
  const customers = await repo.list('customers', { since: new Date(now - 3650 * 86400_000).toISOString(), limit: 5000 });

  type Row = { channel: string; enquiries: number; bookings: number; booked_value_cents: number };
  const rows = new Map<string, Row>();
  const row = (channel: string) => rows.get(channel) ?? (rows.set(channel, { channel, enquiries: 0, bookings: 0, booked_value_cents: 0 }), rows.get(channel)!);
  for (const l of leads) row(channelOf(l.attribution, linkChannels)).enquiries++;
  for (const a of appts) {
    if (a.status === 'cancelled') continue;
    const r = row(channelOf(a.attribution, linkChannels));
    r.bookings++;
    r.booked_value_cents += a.final_price_cents ?? a.price_cents ?? 0;
  }

  // First sessions: online bookings in the period by people with no earlier booking.
  const firstSessions = new Set<string>();
  for (const a of appts) {
    if (a.status === 'cancelled') continue;
    const earlier = await repo.list('appointments', { eq: { customer_id: a.customer_id }, until: a.created_at, limit: 1 });
    if (!earlier.some((x) => x.status !== 'cancelled')) firstSessions.add(a.customer_id);
  }

  const campaigns = new Map<string, { campaign: string; enquiries: number; bookings: number }>();
  for (const l of leads) if (l.attribution?.campaign) {
    const c = campaigns.get(l.attribution.campaign) ?? { campaign: l.attribution.campaign, enquiries: 0, bookings: 0 };
    c.enquiries++;
    campaigns.set(c.campaign, c);
  }
  for (const a of appts) if (a.attribution?.campaign && a.status !== 'cancelled') {
    const c = campaigns.get(a.attribution.campaign) ?? { campaign: a.attribution.campaign, enquiries: 0, bookings: 0 };
    c.bookings++;
    campaigns.set(c.campaign, c);
  }

  const codeUses = new Map<string, number>();
  for (const a of appts) if (a.promo_code && a.status !== 'cancelled') codeUses.set(a.promo_code, (codeUses.get(a.promo_code) ?? 0) + 1);

  const reviewsSent = await repo.count('review_requests', { eq: { status: 'sent' }, since });
  const emailsSent = await repo.count('email_sends', { eq: { status: 'sent' }, range: { column: 'sent_at', gte: since } });
  const optins = customers.filter((c) => c.consent_marketing && c.consent_marketing_at && c.consent_marketing_at >= since).length;
  const subscribers = customers.filter((c) => c.consent_marketing).length;

  return {
    days,
    totals: {
      enquiries: leads.length,
      online_bookings: appts.filter((a) => a.status !== 'cancelled').length,
      first_sessions: firstSessions.size,
      booked_value_cents: [...rows.values()].reduce((s, r) => s + r.booked_value_cents, 0),
      link_clicks: links.reduce((s, l) => s + (l.clicks ?? 0), 0),
      reviews_requested: reviewsSent,
      emails_sent: emailsSent,
      new_optins: optins,
      subscribers,
    },
    targets: LAUNCH_TARGETS,
    channels: [...rows.values()].sort((a, b) => b.bookings + b.enquiries - (a.bookings + a.enquiries)),
    campaigns: [...campaigns.values()].sort((a, b) => b.bookings + b.enquiries - (a.bookings + a.enquiries)),
    codes: [...codeUses.entries()].map(([code, uses]) => ({ code, uses })),
    links: links.map((l) => ({ slug: l.slug, name: l.name, channel: l.channel, clicks: l.clicks, last_clicked_at: l.last_clicked_at })).sort((a, b) => b.clicks - a.clicks),
  };
}
