import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import type { Session } from '../auth/session';
import { env } from '../config/env';
import { db } from '../db';
import type { MovementAnalysis } from '../db/types';
import { HttpError } from '../http/respond';
import { emailLayout, escapeHtml as esc, sendEmail } from '../integrations/resend';
import { notify } from '../notifications/service';
import { existsStored, readStored, removeStored, signedUrl, uploadUrl } from '../storage/files';
import { writeNarrative, type Narrative } from './narrative';
import { evaluate, MovementSummary, type Rubric } from './rubric';

/** How long an athlete's report link works. Staff can send a fresh link any time. */
export const SHARE_DAYS = 30;

export const CreateInput = z.object({
  customer_id: z.string().uuid().nullable().optional(),
  athlete_name: z.string().trim().min(2, 'Enter the athlete’s name').max(120),
  athlete_email: z.string().trim().toLowerCase().email('Enter a valid email').max(254).nullable().optional(),
  summary: MovementSummary,
  moments: z.array(z.object({ label: z.string().max(60), t: z.number().min(0).max(60), values: z.record(z.string().max(20), z.number().nullable()) })).max(20).default([]),
  offer_service_id: z.string().uuid().nullable().optional(),
  storage_consent: z.boolean(),
  video_type: z.enum(['mp4', 'webm']).default('mp4'),
});
export type CreateInput = z.infer<typeof CreateInput>;

const firstName = (n: string) => n.trim().split(/\s+/)[0] ?? '';
const files = (a: Pick<MovementAnalysis, 'id'>, videoType: 'mp4' | 'webm') => ({
  video: `${a.id}/replay.${videoType}`,
  pdf: `${a.id}/report.pdf`,
  frame: `${a.id}/frame.jpg`,
});

/** Saves the analysis, scores it and writes the commentary. Returns where the phone uploads the replay, PDF and key frame. */
export async function createAnalysis(raw: unknown, session: Session) {
  const input = CreateInput.parse(raw);
  const repo = db();
  let name = input.athlete_name, email = input.athlete_email ?? null;
  if (input.customer_id) {
    const c = await repo.get('customers', input.customer_id);
    if (!c) throw new HttpError(404, 'Client not found');
    name = c.full_name;
    email = email ?? c.email;
  }
  if (input.offer_service_id && !(await repo.get('services', input.offer_service_id))) throw new HttpError(404, 'Service not found');
  const rubric = evaluate(input.summary, input.summary.movement === 'posture' ? { previousHeight: await lastHeight(input.customer_id ?? null) } : {});
  const narrative = await writeNarrative(rubric, firstName(name));
  let row = await repo.insert('movement_analyses', {
    customer_id: input.customer_id ?? null,
    athlete_name: name,
    athlete_email: email,
    movement: input.summary.movement,
    view: input.summary.view,
    duration_s: input.summary.duration_s,
    quality: input.summary.quality,
    summary: input.summary as unknown as Record<string, unknown>,
    moments: input.moments,
    rubric: rubric as unknown as Record<string, unknown>,
    narrative: narrative as unknown as Record<string, unknown>,
    score: rubric.score,
    band: rubric.band,
    offer_service_id: input.offer_service_id ?? null,
    storage_consent: input.storage_consent,
    created_by: session.email,
  });
  row = await issueShare(row);
  const f = files(row, input.video_type);
  // Media is stored only with the athlete's consent; without it the scores still go on their profile.
  const uploads = input.storage_consent
    ? { video: { path: f.video, ...(await uploadUrl(f.video)) }, pdf: { path: f.pdf, ...(await uploadUrl(f.pdf)) }, frame: { path: f.frame, ...(await uploadUrl(f.frame)) } }
    : {};
  return { analysis: publicAnalysis(row), link: reportLink(row), rubric, narrative, uploads, history: await historyFor(row) };
}

/** The client's most recent measured standing height (for growth rate), from earlier posture and height checks. */
async function lastHeight(customerId: string | null): Promise<{ cm: number; date: string } | null> {
  if (!customerId) return null;
  const rows = await db().list('movement_analyses', { eq: { customer_id: customerId, movement: 'posture' }, orderBy: 'created_at', ascending: false, limit: 20 });
  for (const r of rows) {
    const cm = (r.summary as { posture?: { height?: { standing_cm?: number } } })?.posture?.height?.standing_cm;
    if (typeof cm === 'number') return { cm, date: r.created_at };
  }
  return null;
}

// ------------------------------------------------------------------ share links
const hmac = (s: string) => createHmac('sha256', `movement-report:${env.sessionSecret}`).update(s).digest('base64url');
export function shareToken(id: string, nonce: string): string {
  const body = Buffer.from(`${id}|${nonce}`).toString('base64url');
  return `${body}.${hmac(body)}`;
}
export function readShareToken(token: string): { id: string; nonce: string } | null {
  const [body, sig] = (token ?? '').split('.');
  if (!body || !sig) return null;
  const want = Buffer.from(hmac(body)), got = Buffer.from(sig);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
  const [id, nonce] = Buffer.from(body, 'base64url').toString('utf8').split('|');
  return id && nonce ? { id, nonce } : null;
}
export const reportLink = (a: Pick<MovementAnalysis, 'id' | 'share_nonce'>) => (a.share_nonce ? `${env.siteUrl}/report/movement/${shareToken(a.id, a.share_nonce)}` : null);

async function issueShare(a: MovementAnalysis): Promise<MovementAnalysis> {
  const expires = new Date(Date.now() + SHARE_DAYS * 864e5).toISOString();
  return (await db().update('movement_analyses', a.id, { share_nonce: randomBytes(12).toString('base64url'), share_expires_at: expires }))!;
}

/** After the phone has uploaded: records the files, makes the athlete's link and (optionally) emails it with the PDF. */
export async function finalizeAnalysis(id: string, raw: unknown) {
  const { send_email } = z.object({ send_email: z.boolean().default(false) }).parse(raw ?? {});
  const repo = db();
  let a = await repo.get('movement_analyses', id);
  if (!a) throw new HttpError(404, 'Analysis not found');
  const candidates = { video: [`${a.id}/replay.mp4`, `${a.id}/replay.webm`], pdf: [`${a.id}/report.pdf`], frame: [`${a.id}/frame.jpg`] };
  const found = async (list: string[]) => { for (const p of list) if (await existsStored(p)) return p; return null; };
  a = (await repo.update('movement_analyses', id, {
    video_path: a.storage_consent ? await found(candidates.video) : null,
    pdf_path: a.storage_consent ? await found(candidates.pdf) : null,
    thumb_path: a.storage_consent ? await found(candidates.frame) : null,
  }))!;
  if (!a.share_nonce || !a.share_expires_at || Date.parse(a.share_expires_at) < Date.now()) a = await issueShare(a);
  const email = send_email ? await emailReport(a) : 'not_requested';
  return { analysis: publicAnalysis(a), link: reportLink(a), email };
}

export async function resendReport(id: string, raw: unknown) {
  const { send_email } = z.object({ send_email: z.boolean().default(true) }).parse(raw ?? {});
  let a = await db().get('movement_analyses', id);
  if (!a) throw new HttpError(404, 'Analysis not found');
  a = await issueShare(a);
  const email = send_email ? await emailReport(a) : 'not_requested';
  return { analysis: publicAnalysis(a), link: reportLink(a), email };
}

async function emailReport(a: MovementAnalysis): Promise<'sent' | 'not_configured' | 'failed' | 'no_email'> {
  if (!a.athlete_email) return 'no_email';
  const link = reportLink(a)!;
  const rb = a.rubric as unknown as Rubric, nar = a.narrative as unknown as Narrative;
  const until = new Date(a.share_expires_at!).toLocaleDateString('en-AU', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Australia/Melbourne' });
  const pdf = a.pdf_path ? await readStored(a.pdf_path) : null;
  const score = rb.score == null ? '' : `<p style="font-size:28px;font-weight:bold;color:#14519C;margin:8px 0">${rb.score}/100 · ${esc(rb.band)}</p>`;
  const html = emailLayout(
    `Your ${rb.name.toLowerCase()} analysis`,
    `<p>Hi ${esc(firstName(a.athlete_name))},</p><p>Your ASPARC movement analysis is ready.</p>${score}<p>${esc(nar.summary)}</p>
<p>Your report has your ${a.video_path ? 'slow-motion video, ' : ''}joint angles, what you do well, what to work on, and a 4-week program you can opt in to.${pdf ? ' The PDF is attached too.' : ''}</p>
<p style="color:#5b6670;font-size:13px">The link is private to you and works until ${esc(until)}.</p>`,
    { label: 'Open my report', url: link },
  );
  const res = await sendEmail({
    to: [a.athlete_email],
    subject: `Your ASPARC movement analysis: ${rb.name}`,
    html,
    text: `Hi ${firstName(a.athlete_name)},\n\nYour ASPARC movement analysis is ready${rb.score == null ? '' : ` (${rb.score}/100, ${rb.band})`}.\n\n${nar.summary}\n\nOpen your report: ${link}\n(The link works until ${until}.)`,
    entityType: 'movement_analysis',
    entityId: a.id,
    attachments: pdf ? [{ filename: `ASPARC-movement-report-${a.created_at.slice(0, 10)}.pdf`, content: pdf.toString('base64') }] : undefined,
  });
  if (res.status === 'sent') await db().update('movement_analyses', a.id, { emailed_at: new Date().toISOString() });
  return res.status;
}

// ------------------------------------------------------------------ athlete's view
export async function analysisFromToken(token: string): Promise<MovementAnalysis | null> {
  const t = readShareToken(token);
  if (!t) return null;
  const a = await db().get('movement_analyses', t.id);
  if (!a || !a.share_nonce || a.share_nonce !== t.nonce) return null;
  if (!a.share_expires_at || Date.parse(a.share_expires_at) < Date.now()) return null;
  return a;
}

/** Earlier tests of the same movement for the same client, oldest first, for the progress table. */
export async function historyFor(a: Pick<MovementAnalysis, 'id' | 'customer_id' | 'movement' | 'created_at'>) {
  if (!a.customer_id) return [];
  const rows = await db().list('movement_analyses', { eq: { customer_id: a.customer_id, movement: a.movement }, orderBy: 'created_at', ascending: true, limit: 50 });
  return rows
    .filter((r) => r.id !== a.id && r.created_at <= a.created_at)
    .slice(-6)
    .map((r) => {
      const rb = r.rubric as unknown as Rubric;
      const hm = rb.headline_metric ?? null;
      return { date: r.created_at, score: r.score, band: r.band, metric: hm ? `${hm.value}${hm.unit ? ' ' + hm.unit : ''}` : null, metric_label: hm?.label ?? null };
    });
}

export async function reportData(a: MovementAnalysis, markViewed: boolean) {
  if (markViewed && !a.viewed_at) await db().update('movement_analyses', a.id, { viewed_at: new Date().toISOString() });
  const service = a.offer_service_id ? await db().get('services', a.offer_service_id) : null;
  return {
    a,
    rubric: a.rubric as unknown as Rubric,
    narrative: a.narrative as unknown as Narrative,
    video: a.video_path ? await signedUrl(a.video_path, 4 * 3600) : null,
    pdf: a.pdf_path ? await signedUrl(a.pdf_path, 3600, `ASPARC-movement-report-${a.created_at.slice(0, 10)}.pdf`) : null,
    frame: a.thumb_path ? await signedUrl(a.thumb_path, 4 * 3600) : null,
    paid: service && service.payment_link_url ? { name: service.name, url: service.payment_link_url, price_cents: service.price_cents } : null,
    book: `${env.siteUrl}/book`,
    history: await historyFor(a),
  };
}

export const OptIn = z.object({ choice: z.enum(['program', 'book', 'paid']) });

/** The athlete opts in from their report. ASPARC gets a dashboard notification to follow up. */
export async function optIn(token: string, raw: unknown): Promise<{ redirect: string | null }> {
  const a = await analysisFromToken(token);
  if (!a) throw new HttpError(404, 'This report link has expired. Ask ASPARC for a new one.');
  const { choice } = OptIn.parse(raw);
  const first = !a.opted_in_at;
  await db().update('movement_analyses', a.id, { opted_in_at: a.opted_in_at ?? new Date().toISOString(), opt_in_choice: choice });
  const rb = a.rubric as unknown as Rubric;
  const what = choice === 'program' ? 'opted in to their 4-week movement program' : choice === 'book' ? 'clicked Book online from their movement report' : 'clicked to pay for a coached program';
  if (first || choice !== 'program') {
    await notify({
      type: 'qualified_lead',
      title: `${a.athlete_name} ${what}`,
      body: `${rb.name}${rb.score == null ? '' : `: ${rb.score}/100 (${rb.band})`}.${a.athlete_email ? ` Email: ${a.athlete_email}.` : ''} Follow up to book them in.`,
      severity: 'important',
      linkPath: '/admin/movement',
    });
  }
  if (choice === 'book') return { redirect: `${env.siteUrl}/book` };
  if (choice === 'paid') {
    const s = a.offer_service_id ? await db().get('services', a.offer_service_id) : null;
    return { redirect: s?.payment_link_url ?? `${env.siteUrl}/book` };
  }
  return { redirect: null };
}

// ------------------------------------------------------------------ dashboard
export function publicAnalysis(a: MovementAnalysis) {
  const { share_nonce: _n, ...rest } = a;
  return { ...rest, link: reportLink(a), link_expired: !a.share_expires_at || Date.parse(a.share_expires_at) < Date.now() };
}

export async function listAnalyses(opts: { customer_id?: string | null; limit?: number } = {}) {
  const rows = await db().list('movement_analyses', { eq: opts.customer_id ? { customer_id: opts.customer_id } : undefined, orderBy: 'created_at', ascending: false, limit: opts.limit ?? 100 });
  return rows.map(publicAnalysis);
}

export async function attachToClient(id: string, customerId: string | null) {
  const repo = db();
  if (customerId && !(await repo.get('customers', customerId))) throw new HttpError(404, 'Client not found');
  const a = await repo.update('movement_analyses', id, { customer_id: customerId });
  if (!a) throw new HttpError(404, 'Analysis not found');
  return publicAnalysis(a);
}

export async function deleteAnalysis(id: string) {
  const repo = db();
  const a = await repo.get('movement_analyses', id);
  if (!a) throw new HttpError(404, 'Analysis not found');
  await removeStored([`${id}/replay.mp4`, `${id}/replay.webm`, `${id}/report.pdf`, `${id}/frame.jpg`]);
  await repo.remove('movement_analyses', id);
}
