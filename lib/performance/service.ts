import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import type { Session } from '../auth/session';
import { createClient } from '../clients/service';
import { env } from '../config/env';
import { db } from '../db';
import type { Customer, PerfAthlete, PerfReport, PerfResult, PerfSession, PerfTeam, Service } from '../db/types';
import { HttpError } from '../http/respond';
import { emailLayout, escapeHtml as esc, sendEmail } from '../integrations/resend';
import { isOpenAIConfigured } from '../ai/openai';
import { askAI, type Narrative } from '../movement/narrative';
import { notify } from '../notifications/service';
import { melbourneDate } from '../time/melbourne';
import { DOMAIN_SERVICES, DOMAINS, FLAGSHIP_SERVICE, JUNIOR_SERVICE, type DomainKey, type TestDef } from './catalog';
import { loadCatalog } from './custom';
import { ageOn, evaluate, fmt, loadVelocity, progress, rast, type DomainRubric, type Entry, type Evaluation, type HistoryPoint, type Week } from './evaluate';

/**
 * Performance Testing: squads, testing sessions, results, and one report per
 * athlete per session. Built like Movement Analysis: ratings come from the
 * deterministic rubric (lib/performance/evaluate.ts), the suggested program is
 * staff-only until a coach shares it, and the athlete's private link shows
 * their results, the research behind them and programs they can buy.
 */

export const SHARE_DAYS = 30;
const firstName = (n: string) => n.trim().split(/\s+/)[0] ?? '';
const opt = (max: number) => z.string().trim().max(max).nullable().optional().transform((v) => (v ? v : null));
const listText = (xs: string[]) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);

// ------------------------------------------------------------------ teams
export const TeamInput = z.object({
  name: z.string().trim().min(2, 'Name the team').max(80),
  age_group: opt(30),
  season: opt(30),
  colour: z.string().regex(/^#[0-9A-Fa-f]{6}$/).optional(),
  notes: opt(2000),
}).strict();

export const teamLink = (t: Pick<PerfTeam, 'signup_token'>) => (t.signup_token ? `${env.siteUrl}/join/${t.signup_token}` : null);
const publicTeam = (t: PerfTeam) => ({ ...t, signup_link: t.signup_open ? teamLink(t) : null });

export async function listTeams() {
  const repo = db();
  const [teams, athletes] = await Promise.all([repo.list('perf_teams', { orderBy: 'name', ascending: true, limit: 200 }), repo.list('perf_athletes', { limit: 5000 })]);
  return teams.map((t) => ({ ...publicTeam(t), athletes: athletes.filter((a) => a.team_id === t.id && a.status !== 'inactive').length }));
}
export async function createTeam(raw: unknown) {
  return publicTeam(await db().insert('perf_teams', TeamInput.parse(raw)));
}
export async function updateTeam(id: string, raw: unknown) {
  const v = TeamInput.partial().extend({ signup_open: z.boolean().optional(), new_link: z.boolean().optional() }).strict().parse(raw);
  const t = await db().get('perf_teams', id);
  if (!t) throw new HttpError(404, 'Team not found');
  const { new_link, ...patch } = v;
  const p: Partial<PerfTeam> = { ...patch };
  if (new_link || (v.signup_open && !t.signup_token)) p.signup_token = randomBytes(18).toString('base64url');
  return publicTeam((await db().update('perf_teams', id, p))!);
}
export async function deleteTeam(id: string) {
  if (!(await db().get('perf_teams', id))) throw new HttpError(404, 'Team not found');
  for (const a of await db().list('perf_athletes', { eq: { team_id: id }, limit: 5000 })) await db().update('perf_athletes', a.id, { team_id: null });
  await db().remove('perf_teams', id);
}

// ------------------------------------------------------------------ athletes (clients with a testing profile)
const ProfileFields = {
  team_id: z.string().uuid().nullable().optional(),
  sex: z.enum(['M', 'F']).nullable().optional(),
  position: opt(40),
  dominant_leg: z.enum(['left', 'right', 'both']).nullable().optional(),
  squad_number: z.number().int().min(0).max(999).nullable().optional(),
  status: z.enum(['active', 'injured', 'inactive']).optional(),
  notes: opt(2000),
};
export const AthleteInput = z.object({
  customer_id: z.string().uuid().optional(),
  /** A new client: name plus email or mobile (and date of birth for age norms). */
  client: z.object({ full_name: z.string(), email: z.string().nullable().optional(), phone: z.string().nullable().optional(), date_of_birth: z.string().nullable().optional() }).optional(),
  ...ProfileFields,
}).strict().refine((v) => v.customer_id || v.client, { message: 'Choose a client or add a new one', path: ['customer_id'] });

export interface AthleteRow extends PerfAthlete { full_name: string; email: string | null; date_of_birth: string | null; age: number | null; team_name: string | null }

async function rows(profiles: PerfAthlete[]): Promise<AthleteRow[]> {
  const repo = db();
  const teams = new Map((await repo.list('perf_teams', { limit: 500 })).map((t) => [t.id, t.name]));
  const today = melbourneDate();
  const out: AthleteRow[] = [];
  for (const a of profiles) {
    const c = await repo.get('customers', a.customer_id);
    if (!c) continue;
    out.push({ ...a, full_name: c.full_name, email: c.email, date_of_birth: c.date_of_birth ?? null, age: ageOn(c.date_of_birth, today), team_name: a.team_id ? teams.get(a.team_id) ?? null : null });
  }
  return out.sort((x, y) => x.full_name.localeCompare(y.full_name));
}

export async function listAthletes(opts: { team_id?: string | null } = {}) {
  return rows(await db().list('perf_athletes', { eq: opts.team_id ? { team_id: opts.team_id } : undefined, limit: 5000 }));
}

export async function upsertAthlete(raw: unknown): Promise<AthleteRow> {
  const v = AthleteInput.parse(raw);
  const repo = db();
  if (v.team_id && !(await repo.get('perf_teams', v.team_id))) throw new HttpError(404, 'Team not found');
  const customer: Customer = v.customer_id
    ? ((await repo.get('customers', v.customer_id)) ?? (() => { throw new HttpError(404, 'Client not found'); })())
    : await createClient({ ...v.client });
  const { customer_id: _c, client: _n, ...profile } = v;
  const existing = await repo.findOne('perf_athletes', { customer_id: customer.id });
  const a = existing ? (await repo.update('perf_athletes', existing.id, profile))! : await repo.insert('perf_athletes', { customer_id: customer.id, ...profile });
  return (await rows([a]))[0];
}

export async function updateAthlete(customerId: string, raw: unknown) {
  const v = z.object(ProfileFields).strict().parse(raw);
  const a = await db().findOne('perf_athletes', { customer_id: customerId });
  if (!a) return upsertAthlete({ customer_id: customerId, ...v });
  if (v.team_id && !(await db().get('perf_teams', v.team_id))) throw new HttpError(404, 'Team not found');
  return (await rows([(await db().update('perf_athletes', a.id, v))!]))[0];
}

/**
 * Clients to pick for testing: search by name, email, mobile, sport or club (empty = most
 * recently added). Says whether each already has a testing profile.
 */
export async function searchClients(q: string | null, limit = 20) {
  const repo = db();
  const [customers, profiles, teams] = await Promise.all([
    repo.list('customers', { orderBy: 'created_at', ascending: false, limit: 5000 }),
    repo.list('perf_athletes', { limit: 5000 }),
    repo.list('perf_teams', { limit: 500 }),
  ]);
  const prof = new Map(profiles.map((p) => [p.customer_id, p]));
  const teamName = new Map(teams.map((t) => [t.id, t.name]));
  const term = q?.trim().toLowerCase() ?? '';
  const digits = term.replace(/\D/g, '');
  const today = melbourneDate();
  return customers
    .filter((c) => !term || [c.full_name, c.email, c.sport, c.club].some((x) => (x ?? '').toLowerCase().includes(term)) || (digits.length >= 3 && (c.phone ?? '').replace(/\D/g, '').includes(digits)))
    .slice(0, Math.min(Math.max(limit, 1), 50))
    .map((c) => {
      const p = prof.get(c.id);
      return { id: c.id, full_name: c.full_name, email: c.email, phone: c.phone ?? null, date_of_birth: c.date_of_birth ?? null, age: ageOn(c.date_of_birth, today), sport: c.sport ?? null, athlete: p ? { sex: p.sex, team_name: p.team_id ? teamName.get(p.team_id) ?? null : null, status: p.status } : null };
    });
}

/** Every client tested gets a testing profile, so they show under Athletes and on the squad view. */
async function ensureProfiles(customerIds: string[]) {
  const repo = db();
  for (const id of customerIds) {
    if (!(await repo.get('customers', id))) throw new HttpError(404, 'One of the clients was not found');
    if (!(await repo.findOne('perf_athletes', { customer_id: id }))) await repo.insert('perf_athletes', { customer_id: id } as Partial<PerfAthlete> as PerfAthlete);
  }
}

// ------------------------------------------------------------------ sessions and results
const isDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a date like 2026-12-18');
const TestKeys = z.array(z.string().min(2).max(40)).max(60);
/** Every key must be a built-in or dashboard-built test. */
async function checkTests(keys: string[] | undefined) {
  if (!keys?.length) return;
  const { test } = await loadCatalog();
  const bad = keys.filter((k) => !test[k]);
  if (bad.length) throw new HttpError(422, `Unknown test: ${bad.join(', ')}`);
}
export const SessionInput = z.object({
  name: z.string().trim().min(2, 'Name the session').max(120),
  team_id: z.string().uuid().nullable().optional(),
  date: isDate,
  status: z.enum(['draft', 'in_progress', 'completed']).optional(),
  location: opt(120), surface: opt(60), conditions: opt(200), tester: opt(120), notes: opt(4000),
  tests: TestKeys.default([]),
  athlete_ids: z.array(z.string().uuid()).max(200).default([]),
}).strict();

export async function listSessions() {
  const repo = db();
  const [sessions, teams] = await Promise.all([repo.list('perf_sessions', { orderBy: 'date', ascending: false, limit: 300 }), repo.list('perf_teams', { limit: 500 })]);
  const tn = new Map(teams.map((t) => [t.id, t.name]));
  const reports = await repo.list('perf_reports', { limit: 5000 });
  return sessions.map((s) => ({ ...s, team_name: s.team_id ? tn.get(s.team_id) ?? null : null, reports: reports.filter((r) => r.session_id === s.id).length }));
}

export async function createSession(raw: unknown, session: Session) {
  const v = SessionInput.parse(raw);
  await checkTests(v.tests);
  const repo = db();
  let athletes = v.athlete_ids;
  if (v.team_id) {
    if (!(await repo.get('perf_teams', v.team_id))) throw new HttpError(404, 'Team not found');
    // The team's active athletes, plus any other clients picked for this session.
    athletes = [...(await repo.list('perf_athletes', { eq: { team_id: v.team_id }, limit: 500 })).filter((a) => a.status !== 'inactive').map((a) => a.customer_id), ...athletes];
  }
  await ensureProfiles([...new Set(athletes)]);
  return repo.insert('perf_sessions', { ...v, athlete_ids: [...new Set(athletes)], status: v.status ?? 'draft', created_by: session.email });
}

async function getSession(id: string): Promise<PerfSession> {
  const s = await db().get('perf_sessions', id);
  if (!s) throw new HttpError(404, 'Testing session not found');
  return s;
}

export async function updateSession(id: string, raw: unknown) {
  const v = SessionInput.partial().strict().parse(raw);
  await getSession(id);
  await checkTests(v.tests);
  if (v.athlete_ids) {
    v.athlete_ids = [...new Set(v.athlete_ids)];
    await ensureProfiles(v.athlete_ids);
  }
  return (await db().update('perf_sessions', id, v))!;
}

export async function deleteSession(id: string) {
  const repo = db();
  await getSession(id);
  for (const r of await repo.list('perf_results', { eq: { session_id: id }, limit: 20000 })) await repo.remove('perf_results', r.id);
  for (const r of await repo.list('perf_reports', { eq: { session_id: id }, limit: 5000 })) await repo.remove('perf_reports', r.id);
  await repo.remove('perf_sessions', id);
}

export async function sessionDetail(id: string) {
  const repo = db();
  const s = await getSession(id);
  const [profiles, results, reports] = await Promise.all([
    repo.list('perf_athletes', { limit: 5000 }),
    repo.list('perf_results', { eq: { session_id: id }, limit: 20000 }),
    repo.list('perf_reports', { eq: { session_id: id }, limit: 5000 }),
  ]);
  const athletes: (AthleteRow | { customer_id: string; full_name: string; email: string | null; date_of_birth: string | null; age: number | null; sex: null; position: null; team_name: null; status: 'active' })[] = [];
  for (const cid of s.athlete_ids) {
    const p = profiles.find((x) => x.customer_id === cid);
    if (p) { const [row] = await rows([p]); if (row) athletes.push({ ...row, age: ageOn(row.date_of_birth, s.date) }); continue; }
    const c = await repo.get('customers', cid);
    if (c) athletes.push({ customer_id: c.id, full_name: c.full_name, email: c.email, date_of_birth: c.date_of_birth ?? null, age: ageOn(c.date_of_birth, s.date), sex: null, position: null, team_name: null, status: 'active' });
  }
  return {
    session: s,
    athletes,
    results: results.map((r) => ({ id: r.id, customer_id: r.customer_id, test_key: r.test_key, value: r.value, trials: r.trials, extra: r.extra, status: r.status, pain_flag: r.pain_flag, notes: r.notes })),
    reports: reports.map(publicReport),
  };
}

const ResultInput = z.object({
  customer_id: z.string().uuid(),
  test_key: z.string().min(2).max(40),
  /** null removes the result. */
  value: z.number().finite().nullable().optional(),
  trials: z.array(z.number().finite()).max(12).optional(),
  extra: z.object({ points: z.array(z.object({ load: z.number().min(0).max(600), velocity: z.number().min(0).max(4) })).max(10) }).partial().nullable().optional(),
  status: z.enum(['completed', 'invalid']).optional(),
  pain_flag: z.boolean().optional(),
  notes: opt(1000),
});
export const ResultsInput = z.object({ results: z.array(ResultInput).max(2000) }).strict();

/** The value stored for a test: best trial, RAST mean, or the velocity estimate of 1RM. */
function resolveValue(t: TestDef, r: z.infer<typeof ResultInput>, mass: number | null): number | null {
  if (r.test_key === 'rast' && r.trials?.length) return rast(r.trials, mass)?.mean ?? null;
  if (r.test_key === 'squat_lv' && r.extra?.points?.length) return loadVelocity(r.extra.points)?.e1rm ?? r.value ?? null;
  if (r.value != null) return r.value;
  if (r.trials?.length) return t.higher ? Math.max(...r.trials) : Math.min(...r.trials);
  return null;
}

/** Saves a batch of results from the entry grid (one row per athlete per test). */
export async function saveResults(sessionId: string, raw: unknown, session: Session) {
  const s = await getSession(sessionId);
  const { results } = ResultsInput.parse(raw);
  const { test } = await loadCatalog();
  const repo = db();
  const existing = await repo.list('perf_results', { eq: { session_id: sessionId }, limit: 20000 });
  const errors: { customer_id: string; test_key: string; message: string }[] = [];
  let saved = 0, removed = 0;
  for (const r of results) {
    if (!s.athlete_ids.includes(r.customer_id)) { errors.push({ customer_id: r.customer_id, test_key: r.test_key, message: 'Not in this session' }); continue; }
    const t = test[r.test_key];
    if (!t) { errors.push({ customer_id: r.customer_id, test_key: r.test_key, message: 'Unknown test' }); continue; }
    const mass = results.find((x) => x.customer_id === r.customer_id && x.test_key === 'body_mass_kg')?.value
      ?? existing.find((x) => x.customer_id === r.customer_id && x.test_key === 'body_mass_kg')?.value ?? null;
    const prev = existing.find((x) => x.customer_id === r.customer_id && x.test_key === r.test_key);
    const value = resolveValue(t, r, mass);
    if (value == null) {
      if (prev && (r.value === null || (r.trials && !r.trials.length))) { await repo.remove('perf_results', prev.id); removed++; }
      continue;
    }
    if (value < t.min || value > t.max) { errors.push({ customer_id: r.customer_id, test_key: r.test_key, message: `${t.name} should be between ${t.min} and ${t.max} ${t.unit}` }); continue; }
    const row: Partial<PerfResult> = {
      value: Number(value.toFixed(Math.max(t.dp, 2))),
      trials: r.trials ?? prev?.trials ?? [],
      extra: r.extra ?? prev?.extra ?? null,
      status: r.status ?? prev?.status ?? 'completed',
      pain_flag: r.pain_flag ?? prev?.pain_flag ?? false,
      notes: r.notes !== undefined ? r.notes : prev?.notes ?? null,
    };
    if (prev) await repo.update('perf_results', prev.id, row);
    else await repo.insert('perf_results', { session_id: sessionId, customer_id: r.customer_id, test_key: r.test_key, created_by: session.email, ...row });
    saved++;
  }
  if (s.status === 'draft' && saved) await repo.update('perf_sessions', s.id, { status: 'in_progress' });
  return { saved, removed, errors };
}

// ------------------------------------------------------------------ evaluation
async function athleteContext(customerId: string, onDate: string) {
  const c = await db().get('customers', customerId);
  if (!c) throw new HttpError(404, 'Client not found');
  const p = await db().findOne('perf_athletes', { customer_id: customerId });
  return { c, p, ctx: { sex: p?.sex ?? null, age: ageOn(c.date_of_birth, onDate), firstName: firstName(c.full_name), bodyMass: null as number | null } };
}

/** This session's completed results and the athlete's earlier ones (other sessions, oldest first). */
async function entriesFor(s: PerfSession, customerId: string) {
  const repo = db();
  const all = (await repo.list('perf_results', { eq: { customer_id: customerId }, limit: 20000 })).filter((r) => r.status === 'completed');
  const sessions = new Map<string, PerfSession>();
  for (const id of new Set(all.map((r) => r.session_id))) { const x = await repo.get('perf_sessions', id); if (x) sessions.set(id, x); }
  const entries: Record<string, Entry> = {};
  const history: Record<string, HistoryPoint[]> = {};
  for (const r of all) {
    if (r.session_id === s.id) { entries[r.test_key] = { value: r.value, trials: r.trials, extra: r.extra as Entry['extra'] }; continue; }
    const other = sessions.get(r.session_id);
    if (!other || other.date > s.date || (other.date === s.date && other.created_at >= s.created_at)) continue;
    (history[r.test_key] ??= []).push({ date: other.date, value: r.value });
  }
  for (const k of Object.keys(history)) history[k].sort((a, b) => a.date.localeCompare(b.date));
  const lastMass = history.body_mass_kg?.[history.body_mass_kg.length - 1]?.value ?? null;
  return { entries, history, lastMass };
}

function ruleNarrative(ev: Evaluation, first: string): Narrative {
  const who = first || 'You';
  const rated = ev.domains.filter((d) => d.score != null);
  const parts = ev.domains.filter((d) => d.domain !== 'body').map((d) => `${d.name}: ${d.score != null ? `${d.score}/100 (${d.band})` : 'tracked against your own results'}`);
  const take = (k: 'pros' | 'cons', n: number) => {
    const out: string[] = [];
    for (let i = 0; out.length < n && i < 6; i++) for (const d of ev.domains) if (d[k][i] && out.length < n) out.push(d[k][i]);
    return out;
  };
  const best = [...rated].sort((a, b) => b.score! - a.score!)[0], worst = [...rated].sort((a, b) => a.score! - b.score!)[0];
  return {
    headline: rated.length ? `${who === 'You' ? 'Your' : `${who}'s`} performance profile: strongest in ${best.name.toLowerCase()}` : `${who === 'You' ? 'Your' : `${who}'s`} performance testing results`,
    summary: `${parts.join('. ')}.${worst && worst !== best ? ` The biggest opportunity is ${worst.name.toLowerCase()}.` : ''}`,
    strengths: take('pros', 5),
    improvements: take('cons', 5),
    source: 'rubric',
  };
}

const SYSTEM = `You are an ASPARC sports scientist writing the overview of a physical testing session for one athlete (they may be a teenager).
Use ONLY the facts provided: domain scores, rated findings (with their norms or ASPARC targets) and unrated results (tracked against the athlete's own previous tests). Do not add new numbers, norms, percentages, diagnoses, injury predictions or research claims. When a result is compared with a norm, keep the population named in the facts. Encourage progress against their own previous results.
Do not mention a training program or prices; the coach shares those separately.
Australian English, warm and direct, short sentences, no jargon without a plain explanation.
Return JSON: {"headline": string (max 70 chars), "summary": string (2-4 sentences), "strengths": string[] (1-5 items, one sentence each), "improvements": string[] (0-5 items, one sentence each with a practical cue)}.`;

async function writeNarrative(ev: Evaluation, first: string): Promise<Narrative> {
  const fallback = ruleNarrative(ev, first);
  if (!isOpenAIConfigured() || !ev.domains.length) return fallback;
  const facts = {
    athlete_first_name: first || null,
    domains: ev.domains.map((d) => ({
      domain: d.name, score: d.score, band: d.band,
      results: d.results.map((r) => ({ measure: r.label, value: r.value, detail: r.note ?? null })),
      findings: d.findings.filter((f) => f.status !== 'na').map((f) => ({ test: f.label, measured: f.value, target: f.target, result: f.status, change: f.progress ?? null, if_good: f.strength, if_not: f.improve })),
    })),
  };
  return askAI(SYSTEM, facts, fallback, 5);
}

/** One program from every domain: weakest domains first, no repeats. */
function combineProgram(domains: DomainRubric[]): Week[] {
  const ds = domains.filter((d) => d.program.length).sort((a, b) => (a.score ?? 101) - (b.score ?? 101));
  const pick = (week: number, cap: number) => {
    const lists = ds.map((d) => d.program[week]?.items ?? []);
    const out: Week['items'] = [], seen = new Set<string>();
    for (let i = 0; out.length < cap && lists.some((l) => l.length > i); i++)
      for (const l of lists) { const it = l[i]; if (it && !seen.has(it.id) && out.length < cap) { seen.add(it.id); out.push(it); } }
    return out;
  };
  return [
    { weeks: 'Weeks 1–2', focus: 'Technique and foundations: crisp, low-fatigue reps, mobility daily', items: pick(0, 7) },
    { weeks: 'Weeks 3–4', focus: 'Progress load, speed or volume when technique is clean; re-test in week 5', items: pick(1, 7) },
  ].filter((w) => w.items.length);
}

const purchasable = (s: Service) => s.availability === 'available' && s.price_status === 'approved' && !!s.payment_link_url && s.price_cents != null;

/** Programs to offer: matched to the weakest domains, then the flagship (or the Academy for juniors). */
export async function suggestOffers(ev: Evaluation, age: number | null): Promise<string[]> {
  const all = (await db().list('services', { limit: 500 })).filter(purchasable);
  const bySlug = new Map(all.map((s) => [s.slug, s]));
  const out: string[] = [];
  const weak = ev.domains.filter((d) => d.domain !== 'body' && (d.score == null ? d.findings.some((f) => f.status === 'work') : d.score < 70)).sort((a, b) => (a.score ?? 0) - (b.score ?? 0));
  for (const d of weak) {
    for (const slug of DOMAIN_SERVICES[d.domain as Exclude<DomainKey, 'body'>] ?? []) {
      const s = bySlug.get(slug);
      if (s && !out.includes(s.id)) { out.push(s.id); break; }
    }
    if (out.length >= 2) break;
  }
  for (const slug of age != null && age < 19 ? [JUNIOR_SERVICE, FLAGSHIP_SERVICE] : [FLAGSHIP_SERVICE]) {
    const s = bySlug.get(slug);
    if (s && !out.includes(s.id) && out.length < 3) out.push(s.id);
  }
  return out;
}

// ------------------------------------------------------------------ reports
export function publicReport(r: PerfReport) {
  const { share_nonce: _n, ...rest } = r;
  return { ...rest, link: reportLink(r), link_expired: !r.share_expires_at || Date.parse(r.share_expires_at) < Date.now() };
}

async function getReport(id: string) {
  const r = await db().get('perf_reports', id);
  if (!r) throw new HttpError(404, 'Report not found');
  return r;
}

/** Builds (or rebuilds) an athlete's report for a session from their saved results. */
export async function composeReport(sessionId: string, customerId: string, session: Session) {
  const repo = db();
  const s = await getSession(sessionId);
  if (!s.athlete_ids.includes(customerId)) throw new HttpError(422, 'That athlete isn’t in this session.');
  const { c, ctx } = await athleteContext(customerId, s.date);
  const { entries, history, lastMass } = await entriesFor(s, customerId);
  if (!Object.keys(entries).length) throw new HttpError(422, `No results saved for ${c.full_name} yet.`);
  ctx.bodyMass = lastMass;
  const cat = await loadCatalog();
  const ev = evaluate(entries, ctx, history, cat);
  const narrative = await writeNarrative(ev, ctx.firstName);
  const program = combineProgram(ev.domains);
  const prev = await repo.findOne('perf_reports', { session_id: sessionId, customer_id: customerId });
  const row: Partial<PerfReport> = {
    athlete_name: c.full_name, athlete_email: c.email, status: 'ready',
    evaluation: ev as unknown as Record<string, unknown>, narrative: narrative as unknown as Record<string, unknown>, program,
  };
  const r = prev
    ? (await repo.update('perf_reports', prev.id, row))!
    : await repo.insert('perf_reports', { session_id: sessionId, customer_id: customerId, offer_service_ids: await suggestOffers(ev, ctx.age), created_by: session.email, ...row });
  return publicReport(r);
}

/** Builds reports for every athlete in the session who has results. */
export async function composeAll(sessionId: string, session: Session) {
  const s = await getSession(sessionId);
  const withResults = new Set((await db().list('perf_results', { eq: { session_id: sessionId }, limit: 20000 })).map((r) => r.customer_id));
  const reports = [];
  for (const id of s.athlete_ids.filter((x) => withResults.has(x))) reports.push(await composeReport(sessionId, id, session));
  if (reports.length && s.status !== 'completed') await db().update('perf_sessions', s.id, { status: 'completed' });
  return { reports };
}

export async function listReports(opts: { customer_id?: string | null; session_id?: string | null } = {}) {
  const repo = db();
  const eq = opts.customer_id ? { customer_id: opts.customer_id } : opts.session_id ? { session_id: opts.session_id } : undefined;
  const reports = await repo.list('perf_reports', { eq, orderBy: 'created_at', ascending: false, limit: 500 });
  const sessions = new Map<string, PerfSession>();
  for (const id of new Set(reports.map((r) => r.session_id))) { const s = await repo.get('perf_sessions', id); if (s) sessions.set(id, s); }
  return reports.map((r) => {
    const ev = r.evaluation as unknown as Evaluation;
    return { ...publicReport(r), session_name: sessions.get(r.session_id)?.name ?? '', session_date: sessions.get(r.session_id)?.date ?? null, profile: ev?.profile ?? {} };
  });
}

export async function reportDetail(id: string) {
  const r = await getReport(id);
  const s = await db().get('perf_sessions', r.session_id);
  const services = (await db().list('services', { limit: 500 })).filter(purchasable).map((x) => ({ id: x.id, name: x.name, price_cents: x.price_cents, price_unit: x.price_unit, category: x.category }));
  return { report: publicReport(r), session: s, evaluation: r.evaluation as unknown as Evaluation, narrative: r.narrative as unknown as Narrative, services };
}

export const OffersInput = z.object({ offer_service_ids: z.array(z.string().uuid()).max(6) }).strict();
export async function updateOffers(id: string, raw: unknown) {
  const v = OffersInput.parse(raw);
  await getReport(id);
  for (const sid of v.offer_service_ids) {
    const s = await db().get('services', sid);
    if (!s || !purchasable(s)) throw new HttpError(422, 'Only available services with an approved price and a payment link can be offered.');
  }
  return publicReport((await db().update('perf_reports', id, { offer_service_ids: [...new Set(v.offer_service_ids)] }))!);
}

export async function deleteReport(id: string) {
  await getReport(id);
  await db().remove('perf_reports', id);
}

// ------------------------------------------------------------------ share links
const hmac = (s: string) => createHmac('sha256', `performance-report:${env.sessionSecret}`).update(s).digest('base64url');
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
export const reportLink = (r: Pick<PerfReport, 'id' | 'share_nonce'>) => (r.share_nonce ? `${env.siteUrl}/report/performance/${shareToken(r.id, r.share_nonce)}` : null);
const linkLive = (r: PerfReport) => !!r.share_nonce && !!r.share_expires_at && Date.parse(r.share_expires_at) > Date.now();
async function issueShare(r: PerfReport) {
  return (await db().update('perf_reports', r.id, { share_nonce: randomBytes(12).toString('base64url'), share_expires_at: new Date(Date.now() + SHARE_DAYS * 864e5).toISOString() }))!;
}

/** Makes a fresh 30-day link and (optionally) emails it. */
export async function sendReport(id: string, raw: unknown) {
  const { send_email } = z.object({ send_email: z.boolean().default(false) }).parse(raw ?? {});
  let r = await getReport(id);
  if (r.status !== 'ready') throw new HttpError(422, 'Build the report first.');
  r = await issueShare(r);
  const email = send_email ? await emailReport(r) : 'not_requested';
  return { report: publicReport(r), link: reportLink(r), email };
}

async function emailReport(r: PerfReport): Promise<'sent' | 'not_configured' | 'failed' | 'no_email'> {
  if (!r.athlete_email) return 'no_email';
  const link = reportLink(r)!, nar = r.narrative as unknown as Narrative;
  const until = new Date(r.share_expires_at!).toLocaleDateString('en-AU', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Australia/Melbourne' });
  const res = await sendEmail({
    to: [r.athlete_email],
    subject: 'Your ASPARC performance testing report',
    html: emailLayout('Your performance testing report', `<p>Hi ${esc(firstName(r.athlete_name))},</p><p>Your ASPARC testing report is ready.</p><p>${esc(nar.summary ?? '')}</p><p>It shows your results, how they compare with research norms for your age where they exist, your progress since last time, and what to work on.</p><p style="color:#5b6670;font-size:13px">The link is private to you and works until ${esc(until)}.</p>`, { label: 'Open my report', url: link }),
    text: `Hi ${firstName(r.athlete_name)},\n\nYour ASPARC performance testing report is ready.\n\n${nar.summary ?? ''}\n\nOpen it: ${link}\n(The link works until ${until}.)`,
    entityType: 'perf_report',
    entityId: r.id,
  });
  if (res.status === 'sent') await db().update('perf_reports', r.id, { emailed_at: new Date().toISOString() });
  return res.status;
}

export const ShareProgramInput = z.object({ items: z.array(z.string().max(40)).max(40).nullable(), send_email: z.boolean().default(false) });
/** The coach chooses which suggested exercises the athlete sees (null stops sharing). */
export async function shareProgram(id: string, raw: unknown, session: Session) {
  const v = ShareProgramInput.parse(raw);
  let r = await getReport(id);
  if (v.items === null) {
    r = (await db().update('perf_reports', r.id, { program_shared: null, program_shared_at: null, program_shared_by: null }))!;
    return { report: publicReport(r), link: reportLink(r), email: 'not_requested' as const };
  }
  const keep = new Set(v.items);
  const program = (r.program as Week[]).map((w) => ({ ...w, items: w.items.filter((i) => keep.has(i.id)) })).filter((w) => w.items.length);
  if (!program.length) throw new HttpError(422, 'Choose at least one exercise to share.');
  r = (await db().update('perf_reports', r.id, { program_shared: program, program_shared_at: new Date().toISOString(), program_shared_by: session.email }))!;
  if (!linkLive(r)) r = await issueShare(r);
  let email: 'sent' | 'not_configured' | 'failed' | 'no_email' | 'not_requested' = 'not_requested';
  if (v.send_email) {
    if (!r.athlete_email) email = 'no_email';
    else {
      const res = await sendEmail({
        to: [r.athlete_email], subject: 'Your ASPARC training program',
        html: emailLayout('Your training program', `<p>Hi ${esc(firstName(r.athlete_name))},</p><p>Your ASPARC coach has shared a 4-week program built from your testing results. Each exercise has the sets, reps and coaching cues.</p>`, { label: 'Open my program', url: `${reportLink(r)}#program` }),
        text: `Hi ${firstName(r.athlete_name)},\n\nYour ASPARC coach has shared a 4-week program built from your testing.\n\nOpen it: ${reportLink(r)}#program`,
        entityType: 'perf_report', entityId: r.id,
      });
      email = res.status;
    }
  }
  return { report: publicReport(r), link: reportLink(r), email };
}

// ------------------------------------------------------------------ athlete's view
export async function reportFromToken(token: string): Promise<PerfReport | null> {
  const t = readShareToken(token);
  if (!t) return null;
  const r = await db().get('perf_reports', t.id);
  if (!r || !r.share_nonce || r.share_nonce !== t.nonce) return null;
  if (!r.share_expires_at || Date.parse(r.share_expires_at) < Date.now()) return null;
  return r;
}

export async function reportData(r: PerfReport, markViewed: boolean) {
  if (markViewed && !r.viewed_at) await db().update('perf_reports', r.id, { viewed_at: new Date().toISOString() });
  const s = await db().get('perf_sessions', r.session_id);
  const ev = r.evaluation as unknown as Evaluation;
  const offers: { id: string; name: string; summary: string; price_cents: number; price_unit: string | null; reason: string }[] = [];
  for (const id of r.offer_service_ids ?? []) {
    const sv = await db().get('services', id);
    if (!sv || !purchasable(sv)) continue;
    const domain = (Object.keys(DOMAIN_SERVICES) as Exclude<DomainKey, 'body'>[]).find((k) => DOMAIN_SERVICES[k].includes(sv.slug) && ev.domains.some((d) => d.domain === k));
    const dname = DOMAINS.find((d) => d.key === domain)?.name.toLowerCase();
    offers.push({ id: sv.id, name: sv.name, summary: sv.summary, price_cents: sv.price_cents!, price_unit: sv.price_unit, reason: dname ? `Matched to your ${dname} results` : 'Recommended by your ASPARC coach' });
  }
  return {
    r,
    session: s,
    evaluation: ev,
    narrative: r.narrative as unknown as Narrative,
    program: r.program_shared_at ? ((r.program_shared ?? []) as Week[]) : null,
    offers,
    book: `${env.siteUrl}/book`,
  };
}

export const OptIn = z.object({ choice: z.enum(['program', 'book', 'buy']), service_id: z.string().uuid().optional() });

/** From the athlete's report: start the program, book, or buy a program. ASPARC is notified to follow up. */
export async function optIn(token: string, raw: unknown): Promise<{ redirect: string | null }> {
  const r = await reportFromToken(token);
  if (!r) throw new HttpError(404, 'This report link has expired. Ask ASPARC for a new one.');
  const { choice, service_id } = OptIn.parse(raw);
  if (choice === 'program' && !r.program_shared_at) throw new HttpError(409, 'Your coach hasn’t shared a program yet.');
  let service: Service | null = null;
  if (choice === 'buy') {
    if (!service_id || !(r.offer_service_ids ?? []).includes(service_id)) throw new HttpError(404, 'That program isn’t offered on this report.');
    service = await db().get('services', service_id);
    if (!service || !purchasable(service)) throw new HttpError(409, 'That program isn’t available to buy online right now. Book a session instead.');
  }
  const now = new Date().toISOString();
  const first = !r.opted_in_at;
  await db().update('perf_reports', r.id, {
    opted_in_at: r.opted_in_at ?? now, opt_in_choice: choice,
    ...(service ? { purchase_service_id: service.id, purchase_clicked_at: now } : {}),
  });
  if (first || choice !== 'program') {
    const what = choice === 'program' ? 'started their shared training program' : choice === 'book' ? 'clicked Book from their testing report' : `went to pay for ${service!.name}`;
    await notify({
      type: 'qualified_lead',
      title: `${r.athlete_name} ${what}`,
      body: `Performance testing report.${r.athlete_email ? ` Email: ${r.athlete_email}.` : ''} ${choice === 'buy' ? 'Check Stripe for the payment, then book them in.' : 'Follow up to book them in.'}`,
      severity: 'important',
      linkPath: '/admin/performance',
    });
  }
  if (choice === 'book') return { redirect: `${env.siteUrl}/book` };
  if (choice === 'buy') return { redirect: service!.payment_link_url };
  return { redirect: null };
}

// ------------------------------------------------------------------ squad overview and leaderboards
/** Latest completed result per test for each athlete in a team (or everyone), their domain profile, and leaderboards. */
export async function squadOverview(teamId: string | null) {
  const repo = db();
  const athletes = (await listAthletes({ team_id: teamId })).filter((a) => a.status !== 'inactive');
  const sessions = new Map((await repo.list('perf_sessions', { limit: 2000 })).map((s) => [s.id, s]));
  const today = melbourneDate();
  const cat = await loadCatalog(), TEST = cat.test;
  const out = [];
  const board: Record<string, { customer_id: string; name: string; value: number; date: string }[]> = {};
  for (const a of athletes) {
    const res = (await repo.list('perf_results', { eq: { customer_id: a.customer_id }, limit: 20000 })).filter((r) => r.status === 'completed' && sessions.has(r.session_id));
    const latest: Record<string, { value: number; date: string; trials: number[]; extra: PerfResult['extra'] }> = {};
    for (const r of res) {
      const d = sessions.get(r.session_id)!.date;
      if (!latest[r.test_key] || latest[r.test_key].date <= d) latest[r.test_key] = { value: r.value, date: d, trials: r.trials, extra: r.extra };
    }
    const entries: Record<string, Entry> = Object.fromEntries(Object.entries(latest).map(([k, v]) => [k, { value: v.value, trials: v.trials, extra: v.extra as Entry['extra'] }]));
    const ev = Object.keys(entries).length ? evaluate(entries, { sex: a.sex, age: ageOn(a.date_of_birth, today), firstName: firstName(a.full_name), bodyMass: null }, {}, cat) : null;
    const flags = ev ? ev.domains.flatMap((d) => d.findings.filter((f) => f.status === 'work').map((f) => f.label)) : [];
    for (const [k, v] of Object.entries(latest)) if (TEST[k] && TEST[k].domain !== 'body') (board[k] ??= []).push({ customer_id: a.customer_id, name: a.full_name, value: v.value, date: v.date });
    out.push({ ...a, tested: Object.keys(latest).length, last_tested: Object.values(latest).map((v) => v.date).sort().pop() ?? null, profile: ev?.profile ?? {}, flags });
  }
  const leaderboards = Object.entries(board).map(([k, list]) => ({
    test_key: k, name: TEST[k].name, unit: TEST[k].unit, higher: TEST[k].higher,
    rows: list.sort((x, y) => (TEST[k].higher ? y.value - x.value : x.value - y.value)).slice(0, 10),
  })).sort((a, b) => a.name.localeCompare(b.name));
  const avg: Partial<Record<DomainKey, number>> = {};
  for (const d of DOMAINS) {
    const xs = out.map((a) => a.profile[d.key]).filter((x): x is number => typeof x === 'number');
    if (xs.length) avg[d.key] = Math.round(xs.reduce((s, x) => s + x, 0) / xs.length);
  }
  return { athletes: out, leaderboards, squad_profile: avg };
}

// ------------------------------------------------------------------ one athlete's full history (client profile)
/**
 * Everything Performance Testing holds for one client: their testing profile,
 * every result in every session grouped by test (with change since the last
 * test and the latest rating), and their reports. Shown on the client profile.
 */
export async function athleteHistory(customerId: string) {
  const repo = db();
  const c = await repo.get('customers', customerId);
  if (!c) throw new HttpError(404, 'Client not found');
  const p = await repo.findOne('perf_athletes', { customer_id: customerId });
  const [profile] = p ? await rows([p]) : [null];
  const cat = await loadCatalog();
  const results = await repo.list('perf_results', { eq: { customer_id: customerId }, limit: 20000 });
  const sessions = new Map<string, PerfSession>();
  for (const id of new Set(results.map((r) => r.session_id))) { const x = await repo.get('perf_sessions', id); if (x) sessions.set(id, x); }
  const order = (a: PerfResult, b: PerfResult) => {
    const sa = sessions.get(a.session_id)!, sb = sessions.get(b.session_id)!;
    return sa.date.localeCompare(sb.date) || sa.created_at.localeCompare(sb.created_at);
  };
  const usable = results.filter((r) => sessions.has(r.session_id)).sort(order);

  // Latest completed value per test, rated the same way as a report.
  const latest: Record<string, Entry> = {};
  for (const r of usable) if (r.status === 'completed') latest[r.test_key] = { value: r.value, trials: r.trials, extra: r.extra as Entry['extra'] };
  const today = melbourneDate();
  const ev = Object.keys(latest).length ? evaluate(latest, { sex: p?.sex ?? null, age: ageOn(c.date_of_birth, today), firstName: firstName(c.full_name), bodyMass: null }, {}, cat) : null;
  const rating = new Map<string, { status: string; target: string; basis: string }>();
  for (const d of ev?.domains ?? []) for (const f of d.findings) rating.set(f.key, { status: f.status, target: f.target, basis: f.basis });

  const byTest = new Map<string, PerfResult[]>();
  for (const r of usable) (byTest.get(r.test_key) ?? byTest.set(r.test_key, []).get(r.test_key)!).push(r);
  const tests = [...byTest.entries()].map(([key, list]) => {
    const t = cat.test[key];
    const done = list.filter((r) => r.status === 'completed');
    const last = done[done.length - 1];
    const prev = done.slice(0, -1).map((r) => ({ date: sessions.get(r.session_id)!.date, value: r.value }));
    const change = t && last ? progress(t, last.value, prev) : null;
    return {
      test_key: key, name: t?.name ?? key, short: t?.short ?? key, unit: t?.unit ?? '', domain: t?.domain ?? 'body', higher: t?.higher ?? true, custom: !!t?.custom,
      latest: last ? { value: last.value, text: t ? fmt(t, last.value) : String(last.value), date: sessions.get(last.session_id)!.date } : null,
      change: change ? { text: change.text, direction: change.change } : null,
      rating: rating.get(key) ?? null,
      points: list.map((r) => ({ id: r.id, session_id: r.session_id, session_name: sessions.get(r.session_id)!.name, date: sessions.get(r.session_id)!.date, value: r.value, text: t ? fmt(t, r.value) : String(r.value), status: r.status, pain_flag: r.pain_flag, notes: r.notes })),
    };
  }).sort((a, b) => DOMAINS.findIndex((d) => d.key === a.domain) - DOMAINS.findIndex((d) => d.key === b.domain) || a.name.localeCompare(b.name));

  const sessionList = [...sessions.values()].sort((a, b) => b.date.localeCompare(a.date)).map((s) => ({ id: s.id, name: s.name, date: s.date, results: usable.filter((r) => r.session_id === s.id).length }));
  return { client: { id: c.id, full_name: c.full_name, email: c.email, date_of_birth: c.date_of_birth ?? null }, profile, latest_profile: ev?.profile ?? {}, tests, sessions: sessionList, reports: await listReports({ customer_id: customerId }) };
}

// ------------------------------------------------------------------ team sign-up link (public)
export async function teamFromToken(token: string): Promise<PerfTeam | null> {
  if (!/^[\w-]{16,64}$/.test(token ?? '')) return null;
  const t = await db().findOne('perf_teams', { signup_token: token });
  return t && t.signup_open ? t : null;
}

export const JoinInput = z.object({
  full_name: z.string().trim().min(2, 'Enter your full name').max(160),
  email: z.string().trim().toLowerCase().max(254).refine((v) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v), 'Enter a valid email address'),
  phone: opt(32).refine((v) => !v || /^[+()\d\s-]{8,20}$/.test(v), 'Enter a valid phone number'),
  date_of_birth: isDate.refine((v) => v >= '1940-01-01' && v <= melbourneDate(), 'Enter your real date of birth'),
  sex: z.enum(['M', 'F']).nullable().optional(),
  position: opt(40),
  dominant_leg: z.enum(['left', 'right', 'both']).nullable().optional(),
  guardian_name: opt(120),
  consent_contact: z.literal(true, { errorMap: () => ({ message: 'Tick the box so ASPARC can contact you about testing' }) }),
  guardian_consent: z.boolean().optional(),
  consent_marketing: z.boolean().optional(),
  /** Honeypot: real people never fill it in. */
  website: z.string().max(0).optional(),
}).strict().superRefine((v, c) => {
  const age = ageOn(v.date_of_birth, melbourneDate());
  if (age != null && age < 18) {
    if (!v.guardian_name) c.addIssue({ code: 'custom', path: ['guardian_name'], message: 'A parent or guardian must fill this in for under-18s' });
    if (!v.guardian_consent) c.addIssue({ code: 'custom', path: ['guardian_consent'], message: 'A parent or guardian must give consent for under-18s' });
  }
});

/** An athlete adds themselves to a team from its sign-up link. Matches an existing client by email. */
export async function joinTeam(token: string, raw: unknown) {
  const team = await teamFromToken(token);
  if (!team) throw new HttpError(404, 'This sign-up link isn’t active. Ask your coach for a new one.');
  const v = JoinInput.parse(raw);
  const repo = db();
  const age = ageOn(v.date_of_birth, melbourneDate());
  const now = new Date().toISOString();
  let c = await repo.findOne('customers', { email: v.email });
  if (c) {
    const patch: Partial<Customer> = {};
    if (!c.date_of_birth) patch.date_of_birth = v.date_of_birth;
    if (!c.phone && v.phone) patch.phone = v.phone;
    if (!c.consent_contact) Object.assign(patch, { consent_contact: true, consent_contact_at: now });
    if (Object.keys(patch).length) c = (await repo.update('customers', c.id, patch))!;
  } else {
    c = await repo.insert('customers', {
      full_name: v.full_name, email: v.email, phone: v.phone, date_of_birth: v.date_of_birth, club: team.name,
      preferred_contact: 'email', is_guardian: age != null && age < 18,
      consent_contact: true, consent_contact_at: now, consent_marketing: !!v.consent_marketing, consent_marketing_at: v.consent_marketing ? now : null, source: 'other',
    } as Partial<Customer> as Customer);
  }
  const profile = { team_id: team.id, sex: v.sex ?? null, position: v.position, dominant_leg: v.dominant_leg ?? null, notes: v.guardian_name ? `Registered by parent/guardian ${v.guardian_name} (consent given ${now.slice(0, 10)}).` : null };
  const existing = await repo.findOne('perf_athletes', { customer_id: c.id });
  if (existing) await repo.update('perf_athletes', existing.id, { ...profile, notes: profile.notes ?? existing.notes });
  else await repo.insert('perf_athletes', { customer_id: c.id, ...profile });
  await notify({ type: 'academy_enquiry', title: `${v.full_name} joined ${team.name}`, body: `Signed up from the team link${age != null ? ` (age ${age})` : ''}. Their testing profile is ready.`, severity: 'info', linkPath: '/admin/performance' });
  return { ok: true, team: team.name };
}

