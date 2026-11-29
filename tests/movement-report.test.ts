import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { GET as listGET, POST as createPOST } from '../app/api/admin/movement/route';
import { DELETE as delDELETE, PATCH as attachPATCH } from '../app/api/admin/movement/[id]/route';
import { POST as finalizePOST } from '../app/api/admin/movement/[id]/finalize/route';
import { POST as sendPOST } from '../app/api/admin/movement/[id]/send/route';
import { GET as fileGET, PUT as uploadPUT } from '../app/api/admin/movement/upload/route';
import { POST as optInPOST } from '../app/api/movement/opt-in/route';
import { GET as reportGET } from '../app/report/movement/[token]/route';
import { evaluate } from '../lib/movement/rubric';
import { db } from '../lib/db';
import { adminCookie, ctx, freshDb, mockFetch, req } from './helpers';

const RESEND = { RESEND_API_KEY: 're_test_key', RESEND_FROM: 'ASPARC <hello@asparc.com.au>' };
const goodSquat = { movement: 'squat', view: 'side', duration_s: 6, quality: 0.95, side: { peakKnee: 125, peakHip: 115, trunkAtPeak: 34, shinAtPeak: 36, ankleAtPeak: 32, meanTrunk: 12, strikes: [] } } as const;
const poorSquat = { ...goodSquat, side: { ...goodSquat.side, peakKnee: 70, trunkAtPeak: 55, shinAtPeak: 14 } };
const tokenOf = (link: string) => link.split('/report/movement/')[1];

async function upload(path: string, url: string, type: string, cookie: string) {
  const form = new FormData();
  form.append('', new Blob([type === 'application/pdf' ? '%PDF-1.4 test' : 'bytes'], { type }), 'f');
  const r = await uploadPUT(new Request(`http://localhost${url}`, { method: 'PUT', headers: { cookie, host: 'localhost' }, body: form }));
  assert.equal(r.status, 200, path);
}

async function create(over: Record<string, unknown> = {}) {
  const cookie = await adminCookie('staff');
  const r = await createPOST(req('/api/admin/movement', { cookie, body: { athlete_name: 'Sam Player', athlete_email: 'sam@example.com', summary: goodSquat, storage_consent: true, ...over } }));
  assert.equal(r.status, 201);
  return { cookie, body: (await r.json()) as { analysis: { id: string }; rubric: { score: number; band: string }; narrative: { source: string; summary: string }; uploads: Record<string, { path: string; url: string }> } };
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
});

describe('movement reports: save, upload, share, opt in', () => {
  beforeEach(() => freshDb());

  it('saves, uploads, finalises and emails the athlete a private link with the PDF', async () => {
    freshDb(RESEND);
    const calls = mockFetch([[/POST https:\/\/api\.resend\.com\/emails/, () => ({ body: { id: 'em_1' } })]]);
    const { cookie, body } = await create();
    assert.equal(body.narrative.source, 'rubric');
    assert.deepEqual(Object.keys(body.uploads).sort(), ['frame', 'pdf', 'video']);
    await upload('video', body.uploads.video.url, 'video/mp4', cookie);
    await upload('pdf', body.uploads.pdf.url, 'application/pdf', cookie);
    await upload('frame', body.uploads.frame.url, 'image/jpeg', cookie);
    const f = await finalizePOST(req(`/api/admin/movement/${body.analysis.id}/finalize`, { cookie, body: { send_email: true } }), ctx(body.analysis.id));
    const fin = (await f.json()) as { link: string; email: string; analysis: Record<string, unknown> };
    assert.equal(fin.email, 'sent');
    assert.ok(fin.link.startsWith('https://www.asparc.com.au/report/movement/'));
    assert.ok(!('share_nonce' in fin.analysis), 'the nonce never leaves the server');
    const sent = calls[0].body as { to: string[]; html: string; attachments: { filename: string; content: string }[] };
    assert.deepEqual(sent.to, ['sam@example.com']);
    assert.ok(sent.html.includes(fin.link));
    assert.equal(Buffer.from(sent.attachments[0].content, 'base64').toString().slice(0, 4), '%PDF');

    const page = await reportGET(req('/r'), { params: Promise.resolve({ token: tokenOf(fin.link) }) });
    assert.equal(page.status, 200);
    const html = await page.text();
    assert.ok(html.includes('Sam Player') && html.includes('What you do well') && html.includes('Your 4-week program') && html.includes('<video'));
    assert.equal(page.headers.get('x-robots-tag'), 'noindex, nofollow');
    const stored = await db().get('movement_analyses', body.analysis.id);
    assert.ok(stored!.viewed_at && stored!.video_path && stored!.pdf_path);
    const file = await fileGET(req(`/api/admin/movement/upload?path=${encodeURIComponent(stored!.pdf_path!)}`));
    assert.equal(file.headers.get('content-type'), 'application/pdf');
  });

  it('without storage consent nothing is uploaded, but the scores still save', async () => {
    const { cookie, body } = await create({ storage_consent: false });
    assert.deepEqual(body.uploads, {});
    const fin = (await (await finalizePOST(req('/x', { cookie, body: {} }), ctx(body.analysis.id))).json()) as { link: string };
    const a = await db().get('movement_analyses', body.analysis.id);
    assert.equal(a!.video_path, null);
    assert.ok(fin.link);
  });

  it('opting in notifies ASPARC once; book and paid redirect', async () => {
    const svc = await db().insert('services', { slug: 'movement-program', name: 'Coached movement program', category: 'performance', summary: 's', bookable: true, is_public: true, sort_order: 1, payment_link_url: 'https://buy.stripe.com/test_123', price_cents: 24900, price_status: 'approved', availability: 'available', duration_minutes: 60, price_unit: null });
    const { cookie, body } = await create({ offer_service_id: svc.id });
    const fin = (await (await finalizePOST(req('/x', { cookie, body: {} }), ctx(body.analysis.id))).json()) as { link: string };
    const token = tokenOf(fin.link);
    const html = await (await reportGET(req('/r'), { params: Promise.resolve({ token }) })).text();
    assert.ok(html.includes('Coached program with ASPARC · $249'));
    const p1 = (await (await optInPOST(req('/api/movement/opt-in', { body: { token, choice: 'program' } }))).json()) as { redirect: string | null };
    assert.equal(p1.redirect, null);
    await optInPOST(req('/api/movement/opt-in', { body: { token, choice: 'program' } }));
    assert.equal((await db().list('notifications')).length, 1, 'a second program opt-in does not notify again');
    const paid = (await (await optInPOST(req('/api/movement/opt-in', { body: { token, choice: 'paid' } }))).json()) as { redirect: string };
    assert.equal(paid.redirect, 'https://buy.stripe.com/test_123');
    const book = (await (await optInPOST(req('/api/movement/opt-in', { body: { token, choice: 'book' } }))).json()) as { redirect: string };
    assert.equal(book.redirect, 'https://www.asparc.com.au/book');
    assert.equal((await db().list('notifications')).length, 3);
  });

  it('a resent link replaces the old one; bad or expired links show the expired page', async () => {
    const { cookie, body } = await create();
    const first = (await (await finalizePOST(req('/x', { cookie, body: {} }), ctx(body.analysis.id))).json()) as { link: string };
    const second = (await (await sendPOST(req('/x', { cookie, body: { send_email: false } }), ctx(body.analysis.id))).json()) as { link: string };
    assert.notEqual(first.link, second.link);
    assert.equal((await reportGET(req('/r'), { params: Promise.resolve({ token: tokenOf(first.link) }) })).status, 404);
    assert.equal((await reportGET(req('/r'), { params: Promise.resolve({ token: 'nonsense.token' }) })).status, 404);
    await db().update('movement_analyses', body.analysis.id, { share_expires_at: new Date(Date.now() - 1000).toISOString() });
    assert.equal((await reportGET(req('/r'), { params: Promise.resolve({ token: tokenOf(second.link) }) })).status, 404);
    assert.equal((await optInPOST(req('/api/movement/opt-in', { body: { token: tokenOf(second.link), choice: 'program' } }))).status, 404);
  });

  it('attaches to a client profile, lists by client, and only the owner can delete', async () => {
    const c = await db().insert('customers', { full_name: 'Jordan Athlete', email: 'jordan@example.com', source: 'walk_in' });
    const { cookie, body } = await create();
    const p = await attachPATCH(req('/x', { method: 'PATCH', cookie, body: { customer_id: c.id } }), ctx(body.analysis.id));
    assert.equal(p.status, 200);
    const list = (await (await listGET(req(`/api/admin/movement?customer_id=${c.id}`, { cookie }))).json()) as { analyses: { id: string; score: number }[] };
    assert.equal(list.analyses.length, 1);
    assert.equal((await delDELETE(req('/x', { method: 'DELETE', cookie }), ctx(body.analysis.id))).status, 403);
    assert.equal((await delDELETE(req('/x', { method: 'DELETE', cookie: await adminCookie('owner') }), ctx(body.analysis.id))).status, 200);
    assert.equal(await db().get('movement_analyses', body.analysis.id), null);
  });

  it('with OpenAI configured, the AI rewrites the findings (and falls back if it fails)', async () => {
    freshDb({ OPENAI_API_KEY: 'sk-test' });
    const calls = mockFetch([[/POST https:\/\/api\.openai\.com/, () => ({ body: { choices: [{ message: { content: JSON.stringify({ headline: 'Strong, deep squat', summary: 'You squat deep with great balance.', strengths: ['Great depth.'], improvements: [] }) } }] } })]]);
    const { body } = await create();
    assert.equal(body.narrative.source, 'ai');
    assert.equal(body.narrative.summary, 'You squat deep with great balance.');
    const sent = calls[0].body as { messages: { content: string }[]; response_format: { type: string } };
    assert.equal(sent.response_format.type, 'json_object');
    assert.ok(sent.messages[1].content.includes('Squat depth'), 'the AI only sees the rubric findings');
    mockFetch([[/POST https:\/\/api\.openai\.com/, () => ({ status: 500, body: {} })]]);
    assert.equal((await create()).body.narrative.source, 'rubric');
  });
});
