import { z } from 'zod';
import { env } from '../config/env';
import { db } from '../db';
import type { Customer, EmailCampaign, EmailSend } from '../db/types';
import { HttpError } from '../http/respond';
import { emailLayout, escapeHtml, isResendConfigured, sendBatch, sendEmail } from '../integrations/resend';
import { listKnowledge } from '../kb/service';
import { melbourneDayRange, melbourneDate } from '../time/melbourne';
import { formatBody, personalise, plainBody } from './render';
import { unsubscribeLinks } from './unsubscribe';

/**
 * ASPARC news emails. Spam Act 2003 rules built in:
 *  - only sent to people who ticked "send me ASPARC news" (consent_marketing), never to enquiry-only contacts;
 *  - every email names ASPARC and its address and has a working unsubscribe link plus one-click headers;
 *  - unsubscribing takes effect immediately.
 * One email_sends row per person, so a send that stops part-way resumes without doubling up.
 * Sends are capped per day (MARKETING_EMAIL_DAILY_CAP, default 80) to stay inside Resend's free
 * plan (100 emails a day including booking emails); the daily job sends the rest.
 */

const Url = z
  .string()
  .trim()
  .max(500)
  .refine((v) => /^\/(?!\/)\S*$/.test(v) || /^https:\/\/\S+$/.test(v), 'Use a page on this site (starting with /) or an https:// link');

export const CampaignInput = z.object({
  name: z.string().trim().min(2, 'Name the campaign').max(120),
  subject: z.string().trim().min(2, 'Write a subject line').max(150),
  preheader: z.string().trim().max(200).nullable().optional().transform((v) => v || null),
  heading: z.string().trim().min(2, 'Write a heading').max(150),
  body: z.string().trim().min(10, 'Write the email').max(8000),
  cta_label: z.string().trim().max(60).nullable().optional().transform((v) => v || null),
  cta_url: Url.nullable().optional().or(z.literal('')).transform((v) => v || null),
});

export const dailyCap = () => {
  const n = Number(process.env.MARKETING_EMAIL_DAILY_CAP ?? '');
  return Number.isInteger(n) && n > 0 ? Math.min(n, 5000) : 80;
};

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/** People who asked for ASPARC news and haven't unsubscribed since. */
export const isSubscribed = (c: Customer) =>
  Boolean(c.consent_marketing && c.email && EMAIL_RE.test(c.email) && (!c.marketing_unsubscribed_at || (c.consent_marketing_at && c.consent_marketing_at > c.marketing_unsubscribed_at)));

export async function audience(): Promise<Customer[]> {
  const all = await db().list('customers', { eq: { consent_marketing: true }, limit: 5000 });
  const seen = new Set<string>();
  return all.filter((c) => {
    if (!isSubscribed(c)) return false;
    const e = c.email!.toLowerCase();
    if (seen.has(e)) return false;
    seen.add(e);
    return true;
  });
}

async function addressLine(): Promise<string> {
  const loc = (await listKnowledge()).find((k) => k.key === 'business.location');
  const address = loc?.status === 'approved' ? (loc.data as { address?: string }).address : '';
  return address || '104/12 Ormond Blvd, Bundoora VIC 3083';
}

const absolute = (url: string) => (url.startsWith('/') ? `${env.siteUrl}${url}` : url);

/** The finished email for one person. */
export async function renderCampaign(c: Pick<EmailCampaign, 'subject' | 'preheader' | 'heading' | 'body' | 'cta_label' | 'cta_url'>, to: { name: string | null; unsubscribeUrl: string }, address?: string) {
  const addr = address ?? (await addressLine());
  const body = personalise(c.body, to.name);
  const heading = personalise(c.heading, to.name);
  const cta = c.cta_label && c.cta_url ? { label: c.cta_label, url: absolute(c.cta_url) } : undefined;
  const footer = `ASPARC – Australian Sports Performance and Rehabilitation Centre, ${escapeHtml(addr)}.<br>You're receiving this because you asked for ASPARC news. <a href="${to.unsubscribeUrl}" style="color:#5b6670">Unsubscribe</a>`;
  const html = emailLayout(heading, formatBody(body, env.siteUrl), cta, { preheader: c.preheader ?? undefined, footerHtml: footer });
  const text = [heading, '', plainBody(body, env.siteUrl), cta ? `\n${cta.label}: ${cta.url}` : '', '', '—', `ASPARC – Australian Sports Performance and Rehabilitation Centre, ${addr}`, `Unsubscribe: ${to.unsubscribeUrl}`].join('\n');
  return { subject: personalise(c.subject, to.name), html, text };
}

export async function previewCampaign(c: EmailCampaign) {
  return renderCampaign(c, { name: 'Alex Example', unsubscribeUrl: `${env.siteUrl}/unsubscribe?t=preview` });
}

export async function sendTest(c: EmailCampaign, toEmail: string, toName: string | null) {
  if (!isResendConfigured()) throw new HttpError(503, 'Email isn’t set up (RESEND_API_KEY / RESEND_FROM).');
  const r = await renderCampaign(c, { name: toName, unsubscribeUrl: `${env.siteUrl}/unsubscribe?t=test` });
  const res = await sendEmail({ to: [toEmail], subject: `[Test] ${r.subject}`, html: r.html, text: r.text, entityType: 'email_campaign', entityId: c.id });
  if (res.status !== 'sent') throw new HttpError(502, `The test didn’t send: ${res.error ?? res.status}`);
  return db().update('email_campaigns', c.id, { test_sent_at: new Date().toISOString() });
}

/** Emails sent today (Melbourne) across all campaigns. */
async function sentToday(now: Date): Promise<number> {
  const { start, end } = melbourneDayRange(melbourneDate(now));
  return db().count('email_sends', { eq: { status: 'sent' }, range: { column: 'sent_at', gte: start, lt: end } });
}

/** Starts a send: queues everyone subscribed right now, then sends as many as today's cap allows. */
export async function startCampaign(id: string, actor: string, now = new Date()) {
  const repo = db();
  const c = await repo.get('email_campaigns', id);
  if (!c) throw new HttpError(404, 'Campaign not found');
  if (c.status !== 'draft') throw new HttpError(409, 'This campaign has already been sent.');
  if (!isResendConfigured()) throw new HttpError(503, 'Email isn’t set up (RESEND_API_KEY / RESEND_FROM).');
  const people = await audience();
  if (!people.length) throw new HttpError(422, 'Nobody has opted in to ASPARC news yet, so there is no one to send to.');
  // Claim the campaign first so a double click can't queue it twice.
  await repo.update('email_campaigns', id, { status: 'sending', recipients: people.length, started_at: now.toISOString(), sent_by: actor });
  for (const p of people) {
    try {
      await repo.insert('email_sends', { campaign_id: id, customer_id: p.id, email: p.email!.toLowerCase(), status: 'queued' });
    } catch (e) {
      if (!/duplicate|23505|unique/i.test(String(e))) throw e;
    }
  }
  return processCampaign(id, now);
}

/** Sends queued emails for one campaign, up to what's left of today's cap. */
export async function processCampaign(id: string, now = new Date()) {
  const repo = db();
  let c = await repo.get('email_campaigns', id);
  if (!c || c.status !== 'sending') return { campaign: c, sent: 0, remaining: 0, capped: false };
  const allowance = Math.max(0, dailyCap() - (await sentToday(now)));
  // Re-check everyone still waiting: anyone who unsubscribed since the send started is dropped now.
  const waiting: { row: EmailSend; customer: Customer }[] = [];
  for (const row of await repo.list('email_sends', { eq: { campaign_id: id, status: 'queued' }, orderBy: 'created_at', ascending: true, limit: 5000 })) {
    const customer = row.customer_id ? await repo.get('customers', row.customer_id) : null;
    if (!customer || !isSubscribed(customer) || !EMAIL_RE.test(row.email)) await repo.update('email_sends', row.id, { status: 'skipped', error: 'No longer subscribed' });
    else waiting.push({ row, customer });
  }
  const queued = waiting.slice(0, allowance);
  const address = await addressLine();
  let sent = 0;
  let failed = 0;
  for (let i = 0; i < queued.length; i += 50) {
    const chunk = queued.slice(i, i + 50);
    const ready: { row: EmailSend; email: Awaited<ReturnType<typeof renderCampaign>> & { headers: Record<string, string> } }[] = [];
    for (const { row, customer } of chunk) {
      const u = unsubscribeLinks(env.siteUrl, 'marketing', customer.id);
      const r = await renderCampaign(c, { name: customer.full_name, unsubscribeUrl: u.page }, address);
      ready.push({ row, email: { ...r, headers: u.headers } });
    }
    if (!ready.length) continue;
    const res = await sendBatch(
      ready.map((x) => ({ to: x.row.email, subject: x.email.subject, html: x.email.html, text: x.email.text, headers: x.email.headers })),
      `batch-campaign/${id}/${ready[0].row.id}`,
    );
    const at = new Date().toISOString();
    for (const [n, x] of ready.entries()) {
      if (res.status === 'sent') {
        await repo.update('email_sends', x.row.id, { status: 'sent', sent_at: at, provider_id: res.ids?.[n] ?? null });
        sent++;
      } else {
        await repo.update('email_sends', x.row.id, { status: 'failed', error: (res.error ?? res.status).slice(0, 300) });
        failed++;
      }
    }
    if (res.status !== 'sent') break; // don't hammer a failing service; retry from the dashboard or tomorrow
  }
  const remaining = await repo.count('email_sends', { eq: { campaign_id: id, status: 'queued' } });
  const totalSent = await repo.count('email_sends', { eq: { campaign_id: id, status: 'sent' } });
  const totalFailed = await repo.count('email_sends', { eq: { campaign_id: id, status: 'failed' } });
  c = await repo.update('email_campaigns', id, {
    sent_count: totalSent,
    failed_count: totalFailed,
    ...(remaining === 0 ? { status: 'sent' as const, sent_at: new Date().toISOString() } : {}),
  });
  return { campaign: c, sent, failed, remaining, capped: remaining > 0 && queued.length >= allowance };
}

/** Puts failed emails back in the queue (after fixing whatever went wrong). */
export async function retryFailed(id: string) {
  const repo = db();
  const c = await repo.get('email_campaigns', id);
  if (!c) throw new HttpError(404, 'Campaign not found');
  const failed = await repo.list('email_sends', { eq: { campaign_id: id, status: 'failed' }, limit: 5000 });
  for (const f of failed) await repo.update('email_sends', f.id, { status: 'queued', error: null });
  if (failed.length) await repo.update('email_campaigns', id, { status: 'sending', sent_at: null });
  return processCampaign(id);
}

/** Daily job: carries on any send that hit the cap. */
export async function continueCampaigns(now = new Date()) {
  const sending = await db().list('email_campaigns', { eq: { status: 'sending' }, orderBy: 'started_at', ascending: true });
  let sent = 0;
  for (const c of sending) sent += (await processCampaign(c.id, now)).sent;
  return { campaigns: sending.length, sent };
}
