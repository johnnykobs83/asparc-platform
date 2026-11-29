import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import type { Session } from '../auth/session';
import { env } from '../config/env';
import { db } from '../db';
import type { MovementAnalysis, MovementReport } from '../db/types';
import { HttpError } from '../http/respond';
import { emailLayout, escapeHtml as esc, sendEmail } from '../integrations/resend';
import { notify } from '../notifications/service';
import { existsStored, readStored, removeStored, signedUrl, uploadUrl } from '../storage/files';
import { rubricNarrative, writeSessionNarrative, type Narrative } from './narrative';
import { evaluate, MovementSummary, type Rubric } from './rubric';

/**
 * Movement Analysis reports. A report is one testing session for one athlete
 * (e.g. standing posture, a jump test and a sprint). Each analysed test is saved
 * to the athlete's profile as soon as it's analysed; the combined report, PDF
 * and private link are made when the practitioner finishes the session.
 * The suggested program is staff-only until a practitioner shares it.
 */

/** How long an athlete's report link works. Staff can send a fresh link any time. */
export const SHARE_DAYS = 30;

type Week = Rubric['program'][number];

export const ReportInput = z.object({
  customer_id: z.string().uuid('Choose the athlete'),
  storage_consent: z.boolean().default(false),
  offer_service_id: z.string().uuid().nullable().optional(),
});
export const ReportPatch = z
  .object({ customer_id: z.string().uuid(), storage_consent: z.boolean(), offer_service_id: z.string().uuid().nullable() })
  .partial()
  .strict();
export const TestInput = z.object({
  summary: MovementSummary,
  moments: z.array(z.object({ label: z.string().max(60), t: z.number().min(0).max(60), values: z.record(z.string().max(20), z.number().nullable()) })).max(20).default([]),
  video_type: z.enum(['mp4', 'webm']).default('mp4'),
});
export const ShareProgramInput = z.object({
  /** Exercise ids to share; null stops sharing. */
  items: z.array(z.string().max(40)).max(40).nullable(),
  send_email: z.boolean().default(false),
});

const firstName = (n: string) => n.trim().split(/\s+/)[0] ?? '';
const testFiles = (reportId: string, testId: string, videoType: 'mp4' | 'webm') => ({ video: `${reportId}/${testId}/replay.${videoType}`, frame: `${reportId}/${testId}/frame.jpg` });
const pdfPath = (reportId: string) => `${reportId}/report.pdf`;
const pdfName = (r: Pick<MovementReport, 'athlete_name' | 'created_at'>) => `ASPARC-report-${r.athlete_name.replace(/[^\w-]+/g, '-')}-${r.created_at.slice(0, 10)}.pdf`;

async function getReport(id: string): Promise<MovementReport> {
  const r = await db().get('movement_reports', id);
  if (!r) throw new HttpError(404, 'Report not found');
  return syncAthlete(r);
}
/** Keeps the report's name and email in step with the client profile (it may have been edited since the test). */
async function syncAthlete(r: MovementReport): Promise<MovementReport> {
  if (!r.customer_id) return r;
  const c = await db().get('customers', r.customer_id);
  if (!c || (c.full_name === r.athlete_name && c.email === r.athlete_email)) return r;
  const patch = { athlete_name: c.full_name, athlete_email: c.email };
  for (const t of await testsOf(r.id)) await db().update('movement_analyses', t.id, patch);
  return (await db().update('movement_reports', r.id, patch))!;
}
async function getTest(id: string): Promise<MovementAnalysis> {
  const a = await db().get('movement_analyses', id);
  if (!a) throw new HttpError(404, 'Test not found');
  return a;
}
const testsOf = (reportId: string) => db().list('movement_analyses', { eq: { report_id: reportId }, orderBy: 'created_at', ascending: true, limit: 30 });

// ------------------------------------------------------------------ public shapes (the share nonce never leaves the server)
export function publicTest(a: MovementAnalysis) {
  const { share_nonce: _n, ...rest } = a;
  return rest;
}
export function publicReport(r: MovementReport) {
  const { share_nonce: _n, ...rest } = r;
  return { ...rest, link: reportLink(r), link_expired: !r.share_expires_at || Date.parse(r.share_expires_at) < Date.now() };
}

// ------------------------------------------------------------------ session: report and tests
/** Starts a testing session for an athlete (saved to their profile straight away). */
export async function createReport(raw: unknown, session: Session) {
  const v = ReportInput.parse(raw);
  const repo = db();
  const c = await repo.get('customers', v.customer_id);
  if (!c) throw new HttpError(404, 'Client not found');
  if (v.offer_service_id && !(await repo.get('services', v.offer_service_id))) throw new HttpError(404, 'Service not found');
  const r = await repo.insert('movement_reports', {
    customer_id: c.id,
    athlete_name: c.full_name,
    athlete_email: c.email,
    status: 'draft',
    storage_consent: v.storage_consent,
    offer_service_id: v.offer_service_id ?? null,
    created_by: session.email,
  });
  return publicReport(r);
}

export async function updateReport(id: string, raw: unknown) {
  const v = ReportPatch.parse(raw);
  const repo = db();
  const r = await getReport(id);
  const patch: Partial<MovementReport> = {};
  if (v.customer_id && v.customer_id !== r.customer_id) {
    const c = await repo.get('customers', v.customer_id);
    if (!c) throw new HttpError(404, 'Client not found');
    Object.assign(patch, { customer_id: c.id, athlete_name: c.full_name, athlete_email: c.email });
    for (const t of await testsOf(id)) await repo.update('movement_analyses', t.id, { customer_id: c.id, athlete_name: c.full_name, athlete_email: c.email });
  }
  if (v.storage_consent !== undefined) patch.storage_consent = v.storage_consent;
  if (v.offer_service_id !== undefined) {
    if (v.offer_service_id && !(await repo.get('services', v.offer_service_id))) throw new HttpError(404, 'Service not found');
    patch.offer_service_id = v.offer_service_id;
  }
  return publicReport((await repo.update('movement_reports', id, patch))!);
}

/** The client's most recent measured standing height (for growth rate), from earlier posture and height checks. */
async function lastHeight(customerId: string | null, excludeId?: string): Promise<{ cm: number; date: string } | null> {
  if (!customerId) return null;
  const rows = await db().list('movement_analyses', { eq: { customer_id: customerId, movement: 'posture' }, orderBy: 'created_at', ascending: false, limit: 20 });
  for (const r of rows) {
    if (r.id === excludeId) continue;
    const cm = (r.summary as { posture?: { height?: { standing_cm?: number } } })?.posture?.height?.standing_cm;
    if (typeof cm === 'number') return { cm, date: r.created_at };
  }
  return null;
}
async function score(customerId: string | null, summary: MovementSummary, excludeId?: string): Promise<Rubric> {
  return evaluate(summary, summary.movement === 'posture' ? { previousHeight: await lastHeight(customerId, excludeId) } : {});
}

/** Saves one analysed test to the athlete's report and profile. Returns where the phone uploads its replay and key frame. */
export async function addTest(reportId: string, raw: unknown, session: Session) {
  const r = await getReport(reportId);
  const input = TestInput.parse(raw);
  const rubric = await score(r.customer_id, input.summary);
  const a = await db().insert('movement_analyses', {
    report_id: r.id,
    customer_id: r.customer_id,
    athlete_name: r.athlete_name,
    athlete_email: r.athlete_email,
    movement: input.summary.movement,
    view: input.summary.view,
    duration_s: input.summary.duration_s,
    quality: input.summary.quality,
    summary: input.summary as unknown as Record<string, unknown>,
    moments: input.moments,
    rubric: rubric as unknown as Record<string, unknown>,
    narrative: rubricNarrative(rubric, firstName(r.athlete_name)) as unknown as Record<string, unknown>,
    score: rubric.score,
    band: rubric.band,
    storage_consent: r.storage_consent,
    created_by: session.email,
  });
  const f = testFiles(r.id, a.id, input.video_type);
  const uploads = r.storage_consent ? { video: { path: f.video, ...(await uploadUrl(f.video)) }, frame: { path: f.frame, ...(await uploadUrl(f.frame)) } } : {};
  return { test: publicTest(a), rubric, uploads, history: await historyFor(a) };
}

/** Re-scores a saved test after the practitioner adjusts it (timing marks, foot strikes, side...). */
export async function updateTest(testId: string, raw: unknown) {
  const a = await getTest(testId);
  const input = TestInput.parse(raw);
  if (input.summary.movement !== a.movement) throw new HttpError(422, 'A saved test can’t change to a different movement. Add a new test instead.');
  const rubric = await score(a.customer_id, input.summary, a.id);
  const u = (await db().update('movement_analyses', a.id, {
    view: input.summary.view,
    duration_s: input.summary.duration_s,
    quality: input.summary.quality,
    summary: input.summary as unknown as Record<string, unknown>,
    moments: input.moments,
    rubric: rubric as unknown as Record<string, unknown>,
    narrative: rubricNarrative(rubric, firstName(a.athlete_name)) as unknown as Record<string, unknown>,
    score: rubric.score,
    band: rubric.band,
  }))!;
  let uploads = {};
  if (a.storage_consent && a.report_id) {
    const f = testFiles(a.report_id, a.id, input.video_type);
    uploads = { video: { path: f.video, ...(await uploadUrl(f.video)) }, frame: { path: f.frame, ...(await uploadUrl(f.frame)) } };
  }
  return { test: publicTest(u), rubric, uploads, history: await historyFor(u) };
}

/** After the phone uploads a test's replay and key frame: records which files exist. */
export async function recordTestMedia(testId: string) {
  const a = await getTest(testId);
  if (!a.storage_consent || !a.report_id) return { test: publicTest(a) };
  const found = async (list: string[]) => { for (const p of list) if (await existsStored(p)) return p; return null; };
  const base = `${a.report_id}/${a.id}`;
  const u = (await db().update('movement_analyses', a.id, { video_path: await found([`${base}/replay.mp4`, `${base}/replay.webm`]), thumb_path: await found([`${base}/frame.jpg`]) }))!;
  return { test: publicTest(u) };
}

export async function removeTest(testId: string) {
  const a = await getTest(testId);
  const base = a.report_id ? `${a.report_id}/${a.id}` : a.id;
  await removeStored([`${base}/replay.mp4`, `${base}/replay.webm`, `${base}/frame.jpg`]);
  await db().remove('movement_analyses', a.id);
}

/** One 4-week program from every test's suggestions: each test gets a share, weakest areas first, no repeats. */
export function combineProgram(rbs: Rubric[]): Week[] {
  const withProgram = rbs.filter((rb) => rb.program.length);
  if (withProgram.length <= 1) return withProgram[0]?.program ?? [];
  const pick = (week: number, cap: number) => {
    const lists = withProgram.map((rb) => rb.program[week]?.items ?? []);
    const out: Week['items'] = [], seen = new Set<string>();
    for (let i = 0; out.length < cap && lists.some((l) => l.length > i); i++)
      for (const l of lists) { const it = l[i]; if (it && !seen.has(it.id) && out.length < cap) { seen.add(it.id); out.push(it); } }
    return out;
  };
  return [
    { weeks: 'Weeks 1–2', focus: 'Mobility, control and technique: own the positions at low load', items: pick(0, 7) },
    { weeks: 'Weeks 3–4', focus: 'Strength, power and speed: add load or speed when the pattern is clean; re-test in week 5', items: pick(1, 7) },
  ].filter((w) => w.items.length);
}

/** Finishing the session: writes the combined commentary and program, and returns where the phone uploads the PDF. */
export async function composeReport(reportId: string) {
  const r = await getReport(reportId);
  const tests = await testsOf(r.id);
  if (!tests.length) throw new HttpError(422, 'Add at least one test to the report first.');
  const rubrics = tests.map((t) => t.rubric as unknown as Rubric);
  const narrative = await writeSessionNarrative(rubrics, firstName(r.athlete_name));
  const program = combineProgram(rubrics);
  const u = (await db().update('movement_reports', r.id, { narrative: narrative as unknown as Record<string, unknown>, program }))!;
  // The PDF is always kept (ASPARC's record, downloadable from the profile); videos and photos only with consent.
  const uploads = { pdf: { path: pdfPath(r.id), ...(await uploadUrl(pdfPath(r.id))) } };
  return {
    report: publicReport(u),
    tests: await Promise.all(tests.map(async (t) => ({ test: publicTest(t), rubric: t.rubric as unknown as Rubric, history: await historyFor(t) }))),
    narrative,
    program,
    uploads,
  };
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
export const reportLink = (r: Pick<MovementReport, 'id' | 'share_nonce'>) => (r.share_nonce ? `${env.siteUrl}/report/movement/${shareToken(r.id, r.share_nonce)}` : null);

async function issueShare(r: MovementReport): Promise<MovementReport> {
  const expires = new Date(Date.now() + SHARE_DAYS * 864e5).toISOString();
  return (await db().update('movement_reports', r.id, { share_nonce: randomBytes(12).toString('base64url'), share_expires_at: expires }))!;
}
const linkLive = (r: MovementReport) => !!r.share_nonce && !!r.share_expires_at && Date.parse(r.share_expires_at) > Date.now();

/** After the PDF upload: marks the report ready, makes the athlete's link and (optionally) emails it with the PDF. */
export async function finalizeReport(id: string, raw: unknown) {
  const { send_email } = z.object({ send_email: z.boolean().default(false) }).parse(raw ?? {});
  let r = await getReport(id);
  const tests = await testsOf(r.id);
  const pdf = (await existsStored(pdfPath(r.id))) ? pdfPath(r.id) : null;
  r = (await db().update('movement_reports', r.id, { status: 'ready', pdf_path: pdf, thumb_path: tests.find((t) => t.thumb_path)?.thumb_path ?? null }))!;
  if (!linkLive(r)) r = await issueShare(r);
  const email = send_email ? await emailReport(r) : 'not_requested';
  return { report: publicReport(r), link: reportLink(r), email };
}

export async function resendReport(id: string, raw: unknown) {
  const { send_email } = z.object({ send_email: z.boolean().default(true) }).parse(raw ?? {});
  const r = await issueShare(await getReport(id));
  const email = send_email ? await emailReport(r) : 'not_requested';
  return { report: publicReport(r), link: reportLink(r), email };
}

const testNames = (tests: MovementAnalysis[]) => tests.map((t) => (t.rubric as unknown as Rubric).name);
const listText = (xs: string[]) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);

async function emailReport(r: MovementReport): Promise<'sent' | 'not_configured' | 'failed' | 'no_email'> {
  if (!r.athlete_email) return 'no_email';
  const link = reportLink(r)!;
  const tests = await testsOf(r.id);
  const names = testNames(tests), nar = r.narrative as unknown as Narrative;
  const one = tests.length === 1 ? (tests[0].rubric as unknown as Rubric) : null;
  const until = new Date(r.share_expires_at!).toLocaleDateString('en-AU', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Australia/Melbourne' });
  const pdf = r.pdf_path ? await readStored(r.pdf_path) : null;
  const score = one && one.score != null ? `<p style="font-size:28px;font-weight:bold;color:#14519C;margin:8px 0">${one.score}/100 · ${esc(one.band)}</p>` : '';
  const what = one ? `your ${one.name.toLowerCase()} analysis` : `your testing session (${esc(listText(names).toLowerCase())})`;
  const html = emailLayout(
    one ? `Your ${one.name.toLowerCase()} analysis` : 'Your ASPARC testing report',
    `<p>Hi ${esc(firstName(r.athlete_name))},</p><p>Your ASPARC report for ${what} is ready.</p>${score}<p>${esc(nar.summary ?? '')}</p>
<p>Your report has your results${tests.some((t) => t.video_path) ? ', slow-motion video' : ''}, joint angles, what you do well and what to work on.${pdf ? ' The PDF is attached too.' : ''}</p>
<p style="color:#5b6670;font-size:13px">The link is private to you and works until ${esc(until)}.</p>`,
    { label: 'Open my report', url: link },
  );
  const res = await sendEmail({
    to: [r.athlete_email],
    subject: one ? `Your ASPARC movement analysis: ${one.name}` : `Your ASPARC testing report: ${listText(names)}`,
    html,
    text: `Hi ${firstName(r.athlete_name)},\n\nYour ASPARC report is ready (${listText(names)}).\n\n${nar.summary ?? ''}\n\nOpen your report: ${link}\n(The link works until ${until}.)`,
    entityType: 'movement_report',
    entityId: r.id,
    attachments: pdf ? [{ filename: pdfName(r), content: pdf.toString('base64') }] : undefined,
  });
  if (res.status === 'sent') await db().update('movement_reports', r.id, { emailed_at: new Date().toISOString() });
  return res.status;
}

// ------------------------------------------------------------------ program (practitioner decides what the athlete sees)
/** A practitioner picks which suggested exercises to share (or stops sharing). Only then does the athlete see a program. */
export async function shareProgram(id: string, raw: unknown, session: Session) {
  const v = ShareProgramInput.parse(raw);
  let r = await getReport(id);
  if (v.items === null) {
    r = (await db().update('movement_reports', r.id, { program_shared: null, program_shared_at: null, program_shared_by: null }))!;
    return { report: publicReport(r), link: reportLink(r), email: 'not_requested' as const };
  }
  const keep = new Set(v.items);
  const program = (r.program as Week[]).map((w) => ({ ...w, items: w.items.filter((i) => keep.has(i.id)) })).filter((w) => w.items.length);
  if (!program.length) throw new HttpError(422, 'Choose at least one exercise to share.');
  r = (await db().update('movement_reports', r.id, { program_shared: program, program_shared_at: new Date().toISOString(), program_shared_by: session.email }))!;
  if (!linkLive(r)) r = await issueShare(r);
  const email = v.send_email ? await emailProgram(r) : 'not_requested';
  return { report: publicReport(r), link: reportLink(r), email };
}

async function emailProgram(r: MovementReport): Promise<'sent' | 'not_configured' | 'failed' | 'no_email'> {
  if (!r.athlete_email) return 'no_email';
  const link = `${reportLink(r)!}#program`;
  const n = (r.program_shared as Week[] | null)?.reduce((a, w) => a + w.items.length, 0) ?? 0;
  const res = await sendEmail({
    to: [r.athlete_email],
    subject: 'Your ASPARC training program',
    html: emailLayout('Your training program', `<p>Hi ${esc(firstName(r.athlete_name))},</p><p>Your ASPARC coach has shared a 4-week program with you (${n} exercises), built from your recent testing. Each exercise has the sets, reps and coaching cues.</p>`, { label: 'Open my program', url: link }),
    text: `Hi ${firstName(r.athlete_name)},\n\nYour ASPARC coach has shared a 4-week program with you, built from your recent testing.\n\nOpen it: ${link}`,
    entityType: 'movement_report',
    entityId: r.id,
  });
  return res.status;
}

// ------------------------------------------------------------------ athlete's view
export async function reportFromToken(token: string): Promise<MovementReport | null> {
  const t = readShareToken(token);
  if (!t) return null;
  const r = await db().get('movement_reports', t.id);
  if (!r || !r.share_nonce || r.share_nonce !== t.nonce) return null;
  if (!r.share_expires_at || Date.parse(r.share_expires_at) < Date.now()) return null;
  return r;
}

/** Earlier tests of the same movement for the same client (other sessions), oldest first, for the progress table. */
export async function historyFor(a: Pick<MovementAnalysis, 'id' | 'customer_id' | 'movement' | 'created_at' | 'report_id'>) {
  if (!a.customer_id) return [];
  const rows = await db().list('movement_analyses', { eq: { customer_id: a.customer_id, movement: a.movement }, orderBy: 'created_at', ascending: true, limit: 60 });
  return rows
    .filter((r) => r.id !== a.id && r.created_at <= a.created_at && (!a.report_id || r.report_id !== a.report_id))
    .slice(-6)
    .map((r) => {
      const rb = r.rubric as unknown as Rubric;
      const hm = rb.headline_metric ?? null;
      return { date: r.created_at, score: r.score, band: r.band, metric: hm ? `${hm.value}${hm.unit ? ' ' + hm.unit : ''}` : null, metric_label: hm?.label ?? null };
    });
}

export async function reportData(r: MovementReport, markViewed: boolean) {
  if (markViewed && !r.viewed_at) await db().update('movement_reports', r.id, { viewed_at: new Date().toISOString() });
  const service = r.offer_service_id ? await db().get('services', r.offer_service_id) : null;
  const tests = await testsOf(r.id);
  return {
    r,
    narrative: r.narrative as unknown as Narrative,
    tests: await Promise.all(
      tests.map(async (a) => ({
        a,
        rubric: a.rubric as unknown as Rubric,
        video: a.video_path ? await signedUrl(a.video_path, 4 * 3600) : null,
        frame: a.thumb_path ? await signedUrl(a.thumb_path, 4 * 3600) : null,
        history: await historyFor(a),
      })),
    ),
    /** Only what a practitioner has shared. */
    program: r.program_shared_at ? ((r.program_shared ?? []) as Week[]) : null,
    pdf: r.pdf_path ? await signedUrl(r.pdf_path, 3600, pdfName(r)) : null,
    paid: service && service.payment_link_url ? { name: service.name, url: service.payment_link_url, price_cents: service.price_cents } : null,
    book: `${env.siteUrl}/book`,
  };
}

export const OptIn = z.object({ choice: z.enum(['program', 'book', 'paid']) });

/** From the athlete's report: start the shared program, book, or pay for coaching. ASPARC gets a notification to follow up. */
export async function optIn(token: string, raw: unknown): Promise<{ redirect: string | null }> {
  const r = await reportFromToken(token);
  if (!r) throw new HttpError(404, 'This report link has expired. Ask ASPARC for a new one.');
  const { choice } = OptIn.parse(raw);
  if (choice === 'program' && !r.program_shared_at) throw new HttpError(409, 'Your coach hasn’t shared a program yet.');
  const first = !r.opted_in_at;
  await db().update('movement_reports', r.id, { opted_in_at: r.opted_in_at ?? new Date().toISOString(), opt_in_choice: choice });
  const names = testNames(await testsOf(r.id));
  const what = choice === 'program' ? 'started their shared training program' : choice === 'book' ? 'clicked Book online from their report' : 'clicked to pay for a coached program';
  if (first || choice !== 'program') {
    await notify({
      type: 'qualified_lead',
      title: `${r.athlete_name} ${what}`,
      body: `Report: ${listText(names) || 'testing session'}.${r.athlete_email ? ` Email: ${r.athlete_email}.` : ''} Follow up to book them in.`,
      severity: 'important',
      linkPath: '/admin/movement',
    });
  }
  if (choice === 'book') return { redirect: `${env.siteUrl}/book` };
  if (choice === 'paid') {
    const s = r.offer_service_id ? await db().get('services', r.offer_service_id) : null;
    return { redirect: s?.payment_link_url ?? `${env.siteUrl}/book` };
  }
  return { redirect: null };
}

// ------------------------------------------------------------------ dashboard
const testCard = (t: MovementAnalysis) => {
  const rb = t.rubric as unknown as Rubric;
  return { id: t.id, movement: t.movement, view: t.view, name: rb.name, score: t.score, band: t.band, headline_metric: rb.headline_metric ?? null, video: !!t.video_path, created_at: t.created_at };
};

export async function listReports(opts: { customer_id?: string | null; limit?: number } = {}) {
  const repo = db();
  const reports = await repo.list('movement_reports', { eq: opts.customer_id ? { customer_id: opts.customer_id } : undefined, orderBy: 'created_at', ascending: false, limit: opts.limit ?? 100 });
  const tests = await repo.list('movement_analyses', { eq: opts.customer_id ? { customer_id: opts.customer_id } : undefined, orderBy: 'created_at', ascending: true, limit: 2000 });
  const by = new Map<string, MovementAnalysis[]>();
  for (const t of tests) if (t.report_id) by.set(t.report_id, [...(by.get(t.report_id) ?? []), t]);
  return reports.map((r) => ({ ...publicReport(r), tests: (by.get(r.id) ?? []).map(testCard) }));
}

/** Everything about one report for staff: tests, the suggested and shared program, and the link. */
export async function reportDetail(id: string) {
  const r = await getReport(id);
  const tests = await testsOf(r.id);
  return {
    report: publicReport(r),
    pdf: r.pdf_path ? await signedUrl(r.pdf_path, 3600, pdfName(r)).catch(() => null) : null,
    tests: await Promise.all(tests.map(async (t) => ({ ...testCard(t), rubric: t.rubric as unknown as Rubric, frame: t.thumb_path ? await signedUrl(t.thumb_path, 3600).catch(() => null) : null }))),
  };
}

export async function deleteReport(id: string) {
  const repo = db();
  const r = await getReport(id);
  const tests = await testsOf(r.id);
  const paths = [pdfPath(r.id), `${r.id}/replay.mp4`, `${r.id}/replay.webm`, `${r.id}/frame.jpg`];
  for (const t of tests) paths.push(`${r.id}/${t.id}/replay.mp4`, `${r.id}/${t.id}/replay.webm`, `${r.id}/${t.id}/frame.jpg`, ...[t.video_path, t.thumb_path].filter((p): p is string => !!p));
  await removeStored([...new Set(paths)]);
  for (const t of tests) await repo.remove('movement_analyses', t.id);
  await repo.remove('movement_reports', r.id);
}
