import { z } from 'zod';
import { env } from '../config/env';
import { db } from '../db';
import type { Appointment, Customer, ReviewRequest } from '../db/types';
import { HttpError } from '../http/respond';
import { emailLayout, escapeHtml, isResendConfigured, sendEmail } from '../integrations/resend';
import { listKnowledge } from '../kb/service';
import { firstName } from './render';
import { unsubscribeLinks } from './unsubscribe';

/**
 * Google review requests. Google's rules are built in:
 *  - every client gets the same request – no asking only happy clients first ("review gating");
 *  - no discounts, gifts or entries offered for a review;
 *  - one request per visit at most, and none if they had one recently (default 180 days);
 *  - anyone can turn them off with the link in the email.
 * Sent by the daily marketing job the day after a visit, or by hand from Marketing → Reviews.
 */
export const REVIEW_SETTINGS_KEY = 'settings.reviews';

const GOOGLE_HOSTS = /^(?:g\.page|search\.google\.com|www\.google\.com|google\.com|www\.google\.com\.au|google\.com\.au|maps\.app\.goo\.gl|goo\.gl|maps\.google\.com)$/i;

export const ReviewSettingsInput = z.object({
  enabled: z.boolean(),
  google_review_url: z
    .string()
    .trim()
    .max(500)
    .refine((v) => {
      if (!v) return true;
      try {
        const u = new URL(v);
        return u.protocol === 'https:' && GOOGLE_HOSTS.test(u.hostname);
      } catch {
        return false;
      }
    }, 'Paste the review link from your Google Business Profile (it starts with https://g.page/ or https://search.google.com/)'),
  cooldown_days: z.number().int().min(30).max(730).default(180),
});
export type ReviewSettings = z.output<typeof ReviewSettingsInput>;
const DEFAULTS: ReviewSettings = { enabled: false, google_review_url: '', cooldown_days: 180 };

export async function getReviewSettings(): Promise<ReviewSettings> {
  const item = (await listKnowledge()).find((k) => k.key === REVIEW_SETTINGS_KEY);
  const parsed = ReviewSettingsInput.safeParse({ ...DEFAULTS, ...(item?.data ?? {}) });
  return parsed.success ? parsed.data : DEFAULTS;
}

export async function saveReviewSettings(raw: unknown, actor: string): Promise<ReviewSettings> {
  const s = ReviewSettingsInput.parse(raw);
  if (s.enabled && !s.google_review_url) throw new HttpError(422, 'Add your Google review link before switching requests on.', { google_review_url: 'Needed to switch requests on' });
  const repo = db();
  const existing = await repo.findOne('knowledge_base', { key: REVIEW_SETTINGS_KEY });
  const row = { data: s as unknown as Record<string, unknown>, updated_by: actor, status: 'approved' as const };
  if (existing) await repo.update('knowledge_base', existing.id, row);
  else
    await repo.insert('knowledge_base', {
      key: REVIEW_SETTINGS_KEY,
      category: 'settings',
      title: 'Google review requests',
      content: 'Review request settings (Dashboard → Marketing → Reviews). Not shown to the public or the AI.',
      is_public: false,
      ...row,
    });
  return s;
}

const DAY = 86400_000;

/** Why a visit can't get a request (null = it can). */
export function reviewBlocker(customer: Customer | null, history: ReviewRequest[], settings: ReviewSettings, now: number): string | null {
  if (!customer) return 'Client not found';
  if (!customer.email) return 'No email address';
  if (!customer.consent_contact) return 'No consent to contact';
  if (customer.review_opt_out) return 'Turned off review requests';
  const recent = history.find((r) => r.status === 'sent' && r.sent_at && now - Date.parse(r.sent_at) < settings.cooldown_days * DAY);
  if (recent) return `Asked ${Math.floor((now - Date.parse(recent.sent_at!)) / DAY)} days ago`;
  return null;
}

/** Visits in the last `days` days, newest first, with where each stands. */
export async function recentVisits(days = 21, now = Date.now()) {
  const repo = db();
  const settings = await getReviewSettings();
  const appts = (await repo.list('appointments', { range: { column: 'ends_at', gte: new Date(now - days * DAY).toISOString(), lt: new Date(now).toISOString() }, orderBy: 'ends_at', ascending: false, limit: 300 }))
    .filter((a) => a.status === 'confirmed' || a.status === 'completed');
  const requests = await repo.list('review_requests', { since: new Date(now - 800 * DAY).toISOString(), limit: 2000 });
  const customers = new Map<string, Customer | null>();
  const out = [];
  for (const a of appts) {
    if (!customers.has(a.customer_id)) customers.set(a.customer_id, await repo.get('customers', a.customer_id));
    const c = customers.get(a.customer_id) ?? null;
    const own = requests.find((r) => r.appointment_id === a.id) ?? null;
    out.push({
      appointment_id: a.id,
      ends_at: a.ends_at,
      service_name: a.service_name,
      customer_name: c?.full_name ?? 'Unknown',
      request: own ? { status: own.status, sent_at: own.sent_at, error: own.error } : null,
      blocker: own ? null : reviewBlocker(c, requests.filter((r) => r.customer_id === a.customer_id), settings, now),
    });
  }
  return out;
}

async function sendOne(a: Appointment, customer: Customer, settings: ReviewSettings, actor: string): Promise<ReviewRequest> {
  const repo = db();
  const u = unsubscribeLinks(env.siteUrl, 'reviews', customer.id);
  const name = firstName(customer.full_name);
  const title = `Thanks for coming in, ${name}`;
  const body = [
    `Thanks for choosing ASPARC for your ${a.service_name} session.`,
    'If you have a minute, we’d really appreciate an honest Google review of your experience. Reviews help other athletes and families in Melbourne’s north find us.',
    'It only takes a minute – tap the button below.',
  ];
  const footer = `ASPARC – Australian Sports Performance and Rehabilitation Centre. You're receiving this after your visit. <a href="${u.page}" style="color:#5b6670">Don't ask me for reviews</a>`;
  const res = await sendEmail({
    to: [customer.email!],
    subject: `${name}, how was your session at ASPARC?`,
    html: emailLayout(title, body.map((p) => `<p style="margin:0 0 14px">${escapeHtml(p)}</p>`).join(''), { label: 'Leave a Google review', url: settings.google_review_url }, { footerHtml: footer }),
    text: `${title}\n\n${body.join('\n\n')}\n\nLeave a Google review: ${settings.google_review_url}\n\n—\nASPARC – Australian Sports Performance and Rehabilitation Centre\nDon't ask me for reviews: ${u.page}`,
    headers: u.headers,
    entityType: 'appointment',
    entityId: a.id,
  });
  return repo.insert('review_requests', {
    customer_id: customer.id,
    appointment_id: a.id,
    email: customer.email!,
    status: res.status === 'sent' ? 'sent' : 'failed',
    error: res.status === 'sent' ? null : (res.error ?? res.status).slice(0, 300),
    sent_at: res.status === 'sent' ? new Date().toISOString() : null,
    created_by: actor,
  });
}

/** Staff send one by hand (still respects opt-outs and the cooldown). */
export async function sendReviewRequest(appointmentId: string, actor: string, now = Date.now()): Promise<ReviewRequest> {
  const repo = db();
  const settings = await getReviewSettings();
  if (!settings.google_review_url) throw new HttpError(422, 'Add your Google review link in Marketing → Reviews first.');
  if (!isResendConfigured()) throw new HttpError(503, 'Email isn’t set up (RESEND_API_KEY / RESEND_FROM).');
  const a = await repo.get('appointments', appointmentId);
  if (!a) throw new HttpError(404, 'Booking not found');
  if (a.status !== 'confirmed' && a.status !== 'completed') throw new HttpError(422, 'Only visits that went ahead can get a review request.');
  if (Date.parse(a.ends_at) > now) throw new HttpError(422, 'This visit hasn’t happened yet.');
  if (await repo.findOne('review_requests', { appointment_id: a.id })) throw new HttpError(409, 'A review request has already gone out for this visit.');
  const customer = await repo.get('customers', a.customer_id);
  const history = await repo.list('review_requests', { eq: { customer_id: a.customer_id }, limit: 50 });
  const blocker = reviewBlocker(customer, history, settings, now);
  if (blocker) throw new HttpError(422, `Not sent: ${blocker}.`);
  return sendOne(a, customer!, settings, actor);
}

/**
 * Daily job: visits that ended between 7 days ago and 2 hours ago that haven't had a request.
 * Runs only when switched on and a review link is set.
 */
export async function runReviewRequests(now = Date.now()) {
  const settings = await getReviewSettings();
  if (!settings.enabled || !settings.google_review_url || !isResendConfigured()) return { enabled: false, sent: 0, skipped: 0 };
  const repo = db();
  const appts = (await repo.list('appointments', { range: { column: 'ends_at', gte: new Date(now - 7 * DAY).toISOString(), lt: new Date(now - 2 * 3600_000).toISOString() }, orderBy: 'ends_at', ascending: true, limit: 500 }))
    .filter((a) => a.status === 'confirmed' || a.status === 'completed');
  let sent = 0;
  let skipped = 0;
  const askedToday = new Set<string>();
  for (const a of appts) {
    if (askedToday.has(a.customer_id)) continue; // two visits in a week: one email
    if (await repo.findOne('review_requests', { appointment_id: a.id })) continue;
    const customer = await repo.get('customers', a.customer_id);
    const history = await repo.list('review_requests', { eq: { customer_id: a.customer_id }, limit: 50 });
    if (reviewBlocker(customer, history, settings, now)) {
      skipped++;
      continue;
    }
    const r = await sendOne(a, customer!, settings, 'daily job');
    askedToday.add(a.customer_id);
    if (r.status === 'sent') sent++;
  }
  return { enabled: true, sent, skipped };
}
