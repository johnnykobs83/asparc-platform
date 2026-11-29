import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { GET as listGET, POST as createPOST } from '../app/api/admin/movement/route';
import { DELETE as delDELETE, GET as detailGET, PATCH as patchPATCH } from '../app/api/admin/movement/[id]/route';
import { POST as testPOST } from '../app/api/admin/movement/[id]/tests/route';
import { POST as composePOST } from '../app/api/admin/movement/[id]/compose/route';
import { POST as finalizePOST } from '../app/api/admin/movement/[id]/finalize/route';
import { POST as sendPOST } from '../app/api/admin/movement/[id]/send/route';
import { POST as programPOST } from '../app/api/admin/movement/[id]/program/route';
import { DELETE as testDELETE, PUT as testPUT } from '../app/api/admin/movement/tests/[testId]/route';
import { POST as mediaPOST } from '../app/api/admin/movement/tests/[testId]/media/route';
import { GET as fileGET, PUT as uploadPUT } from '../app/api/admin/movement/upload/route';
import { POST as optInPOST } from '../app/api/movement/opt-in/route';
import { GET as reportGET } from '../app/report/movement/[token]/route';
import { evaluate } from '../lib/movement/rubric';
import { combineProgram } from '../lib/movement/service';
import { db } from '../lib/db';
import { adminCookie, ctx, freshDb, mockFetch, req } from './helpers';

const RESEND = { RESEND_API_KEY: 're_test_key', RESEND_FROM: 'ASPARC <hello@asparc.com.au>' };
const goodSquat = { movement: 'squat', view: 'side', duration_s: 6, quality: 0.95, side: { peakKnee: 125, peakHip: 115, trunkAtPeak: 34, shinAtPeak: 36, ankleAtPeak: 32, meanTrunk: 12, strikes: [] } } as const;
const poorSquat = { ...goodSquat, side: { ...goodSquat.side, peakKnee: 70, trunkAtPeak: 55, shinAtPeak: 14 } };
const jump = { movement: 'jump', view: 'side', duration_s: 3, quality: 0.9, scale: 8, jump: { kind: 'cmj', jumps: [{ flight_s: 0.5 }, { flight_s: 0.52 }], landingKnee: 85 } } as const;
const posture = { movement: 'posture', view: 'front', duration_s: 0, quality: 0.9, scale: 1, posture: { views: { front: { shoulders: 4, pelvis: 1, kneeL: 3, kneeR: 4 }, left: { headFwd: 22, trunk: 2, hipFwd: 4, knee: 2 } }, height: { standing_cm: 160, sitting_cm: 82, age_y: 13.5, sex: 'M' } } } as const;
const tokenOf = (link: string) => link.split('/report/movement/')[1];
const page = async (link: string) => reportGET(req('/r'), { params: Promise.resolve({ token: tokenOf(link) }) });
const tctx = (testId: string) => ({ params: Promise.resolve({ testId }) });

async function upload(url: string, type: string, cookie: string) {
  const form = new FormData();
  form.append('', new Blob([type === 'application/pdf' ? '%PDF-1.4 test' : 'bytes'], { type }), 'f');
  const r = await uploadPUT(new Request(`http://localhost${url}`, { method: 'PUT', headers: { cookie, host: 'localhost' }, body: form }));
  assert.equal(r.status, 200, url);
}

type Up = Record<string, { path: string; url: string }>;
async function startSession(opts: { consent?: boolean; offer?: string } = {}) {
  const cookie = await adminCookie('staff');
  const c = await db().insert('customers', { full_name: 'Sam Player', email: 'sam@example.com', source: 'walk_in' });
  const r = await createPOST(req('/api/admin/movement', { cookie, body: { customer_id: c.id, storage_consent: opts.consent ?? true, offer_service_id: opts.offer ?? null } }));
  assert.equal(r.status, 201);
  const report = ((await r.json()) as { report: { id: string; status: string } }).report;
  const add = async (summary: unknown) => {
    const t = await testPOST(req('/x', { cookie, body: { summary } }), ctx(report.id));
    assert.equal(t.status, 201);
    return (await t.json()) as { test: { id: string; customer_id: string }; rubric: { score: number | null; name: string }; uploads: Up };
  };
  return { cookie, c, report, add };
}
async function finish(cookie: string, id: string, send = false) {
  const comp = (await (await composePOST(req('/x', { cookie, body: {} }), ctx(id))).json()) as { narrative: { headline: string; source: string }; program: { items: { id: string }[] }[]; tests: unknown[]; uploads: Up };
  return { comp, fin: (await (await finalizePOST(req('/x', { cookie, body: { send_email: send } }), ctx(id))).json()) as { link: string; email: string; report: Record<string, unknown> } };
}

describe('movement rubric', () => {
  it('scores good and poor squats, with strengths, fixes and a program', () => {
    const g = evaluate(goodSquat as never), p = evaluate(poorSquat as never);
    assert.equal(g.band, 'Excellent');
    assert.ok(g.score! >= 85 && g.pros.length === 3 && g.cons.length === 0);
    assert.ok(p.score! < 50 && p.band === 'Needs work' && p.cons.length >= 2);
    assert.ok(p.program[0].items.some((i) => i.id === 'ankle_mob'), 'limited depth and ankle range get ankle work');
    for (const f of [...g.findings, ...p.findings]) assert.ok(g.refs.length && f.ref && f.why, f.key);
  });

  it('caps the score when tracking is poor and says so', () => {
    const r = evaluate({ ...goodSquat, quality: 0.4 } as never);
    assert.ok(r.score! <= 74 && r.limits.some((l) => l.includes('capped')));
  });

  it('front-on knee alignment uses published norms and flags asymmetry', () => {
    const r = evaluate({ movement: 'land', view: 'front', duration_s: 3, quality: 0.9, front: { maxFppaL: 6, maxFppaR: 18, maxPelvis: 2, maxTrunkSide: 3 } } as never);
    const knee = r.findings.find((f) => f.key === 'knee_line')!, sym = r.findings.find((f) => f.key === 'knee_sym')!;
    assert.equal(knee.status, 'work');
    assert.equal(sym.status, 'work');
    assert.equal(knee.ref, 'herrington10');
    assert.ok(r.limits.some((l) => l.includes('screening')));
  });

  it('running: overstriding needs marked foot strikes', () => {
    const base = { movement: 'run', view: 'side', duration_s: 4, quality: 0.9, side: { meanTrunk: 6, peakHip: 62 } };
    assert.equal(evaluate(base as never).findings.find((f) => f.key === 'strike')!.status, 'na');
    const over = evaluate({ ...base, side: { ...base.side, strikes: [{ shin: -16, knee: 8, trunk: 4 }] } } as never);
    assert.equal(over.findings.find((f) => f.key === 'strike')!.status, 'work');
  });

  it('several tests share one program, with each test represented and no repeats', () => {
    const p = combineProgram([evaluate(poorSquat as never), evaluate(jump as never), evaluate(posture as never)]);
    for (const w of p) assert.equal(w.items.length, new Set(w.items.map((i) => i.id)).size, `no repeats in ${w.weeks}`);
    const ids = p.flatMap((w) => w.items.map((i) => i.id));
    assert.ok(ids.includes('ankle_mob') && ids.includes('pogo') && ids.includes('chin_tuck'), ids.join());
    assert.ok(p.every((w) => w.items.length <= 7));
  });
});

describe('movement reports: one session, many tests', () => {
  beforeEach(() => freshDb());

  it('every test saves to the athlete’s profile as soon as it is analysed', async () => {
    const { cookie, c, report, add } = await startSession();
    assert.equal(report.status, 'draft');
    const t1 = await add(goodSquat);
    assert.equal(t1.test.customer_id, c.id);
    assert.deepEqual(Object.keys(t1.uploads).sort(), ['frame', 'video']);
    await add(jump);
    const list = (await (await listGET(req(`/api/admin/movement?customer_id=${c.id}`, { cookie }))).json()) as { reports: { id: string; status: string; tests: { movement: string }[] }[] };
    assert.equal(list.reports.length, 1);
    assert.deepEqual(list.reports[0].tests.map((t) => t.movement), ['squat', 'jump']);
    // adjusting a saved test re-scores it
    const u = (await (await testPUT(req('/x', { method: 'PUT', cookie, body: { summary: poorSquat } }), tctx(t1.test.id))).json()) as { rubric: { score: number } };
    assert.ok(u.rubric.score < 50);
    assert.equal((await testPUT(req('/x', { method: 'PUT', cookie, body: { summary: jump } }), tctx(t1.test.id))).status, 422, 'a test can’t change movement');
    // removing a test
    assert.equal((await testDELETE(req('/x', { method: 'DELETE', cookie }), tctx(t1.test.id))).status, 200);
    const d = (await (await detailGET(req('/x', { cookie }), ctx(report.id))).json()) as { tests: unknown[] };
    assert.equal(d.tests.length, 1);
  });

  it('finishing makes one report and PDF for every test, emailed with a private link', async () => {
    freshDb(RESEND);
    const calls = mockFetch([[/POST https:\/\/api\.resend\.com\/emails/, () => ({ body: { id: 'em_1' } })]]);
    const { cookie, report, add } = await startSession();
    const sq = await add(goodSquat);
    await upload(sq.uploads.video.url, 'video/mp4', cookie);
    await upload(sq.uploads.frame.url, 'image/jpeg', cookie);
    await mediaPOST(req('/x', { cookie, body: {} }), tctx(sq.test.id));
    await add(jump);
    await add(posture);
    const comp = (await (await composePOST(req('/x', { cookie, body: {} }), ctx(report.id))).json()) as { narrative: { headline: string }; program: unknown[]; tests: unknown[]; uploads: Up };
    assert.equal(comp.tests.length, 3);
    assert.ok(comp.narrative.headline.includes('3 tests'));
    assert.ok(comp.program.length >= 1, 'staff see the suggested program');
    await upload(comp.uploads.pdf.url, 'application/pdf', cookie);
    const fin = (await (await finalizePOST(req('/x', { cookie, body: { send_email: true } }), ctx(report.id))).json()) as { link: string; email: string; report: Record<string, unknown> };
    assert.equal(fin.email, 'sent');
    assert.ok(!('share_nonce' in fin.report), 'the nonce never leaves the server');
    const sent = calls[0].body as { to: string[]; subject: string; html: string; attachments: { content: string }[] };
    assert.deepEqual(sent.to, ['sam@example.com']);
    assert.ok(sent.subject.includes('Squat / lunge') && sent.subject.includes('Standing posture'));
    assert.ok(!/program/i.test(sent.html), 'the email doesn’t offer the program');
    assert.equal(Buffer.from(sent.attachments[0].content, 'base64').toString().slice(0, 4), '%PDF');

    const res = await page(fin.link);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('x-robots-tag'), 'noindex, nofollow');
    const html = await res.text();
    assert.ok(html.includes('Testing report') && html.includes('Squat / lunge') && html.includes('Vertical jump') && html.includes('Standing posture and height'));
    assert.ok(html.includes('<video') && html.includes('Best jump height') && html.includes('Maturity offset'));
    assert.ok(!html.includes('Your 4-week program'), 'no program until a practitioner shares it');
    const stored = (await db().get('movement_reports', report.id))!;
    assert.ok(stored.viewed_at && stored.pdf_path && stored.status === 'ready');
    const det = (await (await detailGET(req('/x', { cookie }), ctx(report.id))).json()) as { pdf: string };
    assert.ok(det.pdf, 'staff can download the PDF from the dashboard');
    const file = await fileGET(req(`/api/admin/movement/upload?path=${encodeURIComponent(stored.pdf_path!)}`));
    assert.equal(file.headers.get('content-type'), 'application/pdf');
  });

  it('the program stays with staff until a practitioner chooses exercises and shares it', async () => {
    freshDb(RESEND);
    const calls = mockFetch([[/POST https:\/\/api\.resend\.com\/emails/, () => ({ body: { id: 'em_1' } })]]);
    const { cookie, report, add } = await startSession({ consent: false });
    await add(poorSquat);
    const { comp, fin } = await finish(cookie, report.id);
    const token = tokenOf(fin.link);
    assert.equal((await optInPOST(req('/api/movement/opt-in', { body: { token, choice: 'program' } }))).status, 409, 'nothing to start yet');
    const all = comp.program.flatMap((w) => w.items.map((i) => i.id));
    const pick = all.slice(0, 2);
    assert.equal((await programPOST(req('/x', { cookie, body: { items: [] } }), ctx(report.id))).status, 422);
    const shared = (await (await programPOST(req('/x', { cookie, body: { items: pick, send_email: true } }), ctx(report.id))).json()) as { email: string };
    assert.equal(shared.email, 'sent');
    assert.ok((calls[0].body as { subject: string }).subject.includes('training program'));
    const html = await (await page(fin.link)).text();
    assert.ok(html.includes('Your 4-week program') && html.includes('Shared by your ASPARC coach'));
    const names = comp.program.flatMap((w) => w.items).filter((i) => !pick.includes(i.id)).map((i) => (i as unknown as { name: string }).name);
    for (const n of names) assert.ok(!html.includes(n), `${n} wasn’t chosen`);
    assert.equal((await optInPOST(req('/api/movement/opt-in', { body: { token, choice: 'program' } }))).status, 200);
    // stop sharing
    await programPOST(req('/x', { cookie, body: { items: null } }), ctx(report.id));
    assert.ok(!(await (await page(fin.link)).text()).includes('Your 4-week program'));
  });

  it('without storage consent nothing is uploaded, but the scores still save', async () => {
    const { cookie, report, add } = await startSession({ consent: false });
    const t = await add(goodSquat);
    assert.deepEqual(t.uploads, {});
    const { comp, fin } = await finish(cookie, report.id);
    assert.deepEqual(Object.keys(comp.uploads), ['pdf'], 'the PDF report is always kept so staff can download it');
    assert.ok(fin.link);
    assert.equal((await db().get('movement_reports', report.id))!.pdf_path, null, 'nothing uploaded in this test');
  });

  it('book and paid redirect and notify ASPARC', async () => {
    const svc = await db().insert('services', { slug: 'movement-program', name: 'Coached movement program', category: 'performance', summary: 's', bookable: true, is_public: true, sort_order: 1, payment_link_url: 'https://buy.stripe.com/test_123', price_cents: 24900, price_status: 'approved', availability: 'available', duration_minutes: 60, price_unit: null });
    const { cookie, report, add } = await startSession({ offer: svc.id });
    await add(goodSquat);
    const { fin } = await finish(cookie, report.id);
    const token = tokenOf(fin.link);
    assert.ok((await (await page(fin.link)).text()).includes('Coached program with ASPARC · $249'));
    const paid = (await (await optInPOST(req('/api/movement/opt-in', { body: { token, choice: 'paid' } }))).json()) as { redirect: string };
    assert.equal(paid.redirect, 'https://buy.stripe.com/test_123');
    const book = (await (await optInPOST(req('/api/movement/opt-in', { body: { token, choice: 'book' } }))).json()) as { redirect: string };
    assert.equal(book.redirect, 'https://www.asparc.com.au/book');
    assert.equal((await db().list('notifications')).length, 2);
  });

  it('a resent link replaces the old one; bad or expired links show the expired page', async () => {
    const { cookie, report, add } = await startSession();
    await add(goodSquat);
    const { fin: first } = await finish(cookie, report.id);
    const second = (await (await sendPOST(req('/x', { cookie, body: { send_email: false } }), ctx(report.id))).json()) as { link: string };
    assert.notEqual(first.link, second.link);
    assert.equal((await page(first.link)).status, 404);
    assert.equal((await reportGET(req('/r'), { params: Promise.resolve({ token: 'nonsense.token' }) })).status, 404);
    await db().update('movement_reports', report.id, { share_expires_at: new Date(Date.now() - 1000).toISOString() });
    assert.equal((await page(second.link)).status, 404);
    assert.equal((await optInPOST(req('/api/movement/opt-in', { body: { token: tokenOf(second.link), choice: 'book' } }))).status, 404);
  });

  it('emails the address on the client profile now, even if it changed after the test', async () => {
    freshDb(RESEND);
    const calls = mockFetch([[/POST https:\/\/api\.resend\.com\/emails/, () => ({ body: { id: 'em_1' } })]]);
    const { cookie, c, report, add } = await startSession({ consent: false });
    await add(goodSquat);
    await db().update('customers', c.id, { email: 'sam.new@example.com', full_name: 'Samuel Player' });
    const { fin } = await finish(cookie, report.id, true);
    assert.equal(fin.email, 'sent');
    assert.deepEqual((calls[0].body as { to: string[] }).to, ['sam.new@example.com']);
    assert.equal((await db().get('movement_reports', report.id))!.athlete_name, 'Samuel Player');
  });

  it('moves to another client profile, and only the owner can delete', async () => {
    const { cookie, report, add } = await startSession();
    const t = await add(goodSquat);
    const other = await db().insert('customers', { full_name: 'Jordan Athlete', email: 'jordan@example.com', source: 'walk_in' });
    assert.equal((await patchPATCH(req('/x', { method: 'PATCH', cookie, body: { customer_id: other.id } }), ctx(report.id))).status, 200);
    assert.equal((await db().get('movement_analyses', t.test.id))!.customer_id, other.id);
    assert.equal((await delDELETE(req('/x', { method: 'DELETE', cookie }), ctx(report.id))).status, 403);
    assert.equal((await delDELETE(req('/x', { method: 'DELETE', cookie: await adminCookie('owner') }), ctx(report.id))).status, 200);
    assert.equal(await db().get('movement_reports', report.id), null);
    assert.equal(await db().get('movement_analyses', t.test.id), null);
  });

  it('with OpenAI configured, the AI writes the overview from every test (and falls back if it fails)', async () => {
    freshDb({ OPENAI_API_KEY: 'sk-test' });
    const calls = mockFetch([[/POST https:\/\/api\.openai\.com/, () => ({ body: { choices: [{ message: { content: JSON.stringify({ headline: 'Strong session', summary: 'Deep squat and a good jump.', strengths: ['Squat: great depth.'], improvements: [] }) } }] } })]]);
    const { cookie, report, add } = await startSession({ consent: false });
    await add(goodSquat);
    await add(jump);
    const { comp } = await finish(cookie, report.id);
    assert.equal(comp.narrative.source, 'ai');
    const sent = calls[0].body as { messages: { content: string }[]; response_format: { type: string } };
    assert.equal(sent.response_format.type, 'json_object');
    assert.ok(sent.messages[1].content.includes('Squat depth') && sent.messages[1].content.includes('Best jump height'), 'the AI sees every test’s findings');
    mockFetch([[/POST https:\/\/api\.openai\.com/, () => ({ status: 500, body: {} })]]);
    assert.equal((await finish(cookie, report.id)).comp.narrative.source, 'rubric');
  });
});
