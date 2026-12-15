import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { POST as bookPOST } from '../app/api/bookings/route';
import { POST as promoPOST } from '../app/api/bookings/promo/route';
import { POST as enquiryPOST } from '../app/api/enquiries/route';
import { GET as goGET } from '../app/go/[slug]/route';
import { GET as overviewGET } from '../app/api/admin/marketing/route';
import { POST as linksPOST } from '../app/api/admin/marketing/links/route';
import { POST as codesPOST } from '../app/api/admin/marketing/codes/route';
import { POST as campaignsPOST } from '../app/api/admin/marketing/campaigns/route';
import { POST as campaignActionPOST } from '../app/api/admin/marketing/campaigns/[id]/action/route';
import { POST as postsPOST } from '../app/api/admin/marketing/posts/route';
import { POST as reviewsPOST, PUT as reviewsPUT } from '../app/api/admin/marketing/reviews/route';
import { GET as resultsGET } from '../app/api/admin/marketing/results/route';
import { POST as unsubPOST } from '../app/api/unsubscribe/route';
import { melbourneLocalToUtc } from '../lib/bookings/service';
import { db } from '../lib/db';
import type { Practitioner, Service } from '../lib/db/types';
import { listServices } from '../lib/kb/service';
import { channelOf, decodeAttribution, fromLandingUrl } from '../lib/marketing/attribution';
import { LinkInput } from '../lib/marketing/links';
import { applyDiscount } from '../lib/marketing/promo';
import { formatBody } from '../lib/marketing/render';
import { runReviewRequests } from '../lib/marketing/reviews';
import { unsubscribeToken, verifyUnsubscribeToken } from '../lib/marketing/unsubscribe';
import { addDays, melbourneDate } from '../lib/time/melbourne';
import { adminCookie, freshDb, mockFetch, req, validEnquiry, type FetchCall } from './helpers';

const ALL_WEEK = Object.fromEntries(['0', '1', '2', '3', '4', '5', '6'].map((d) => [d, [{ start: 360, end: 1200 }]]));
const DAY = addDays(melbourneDate(), 3);
const startAt = (minutes: number) => melbourneLocalToUtc(DAY, minutes).toISOString();
const RESEND = { RESEND_API_KEY: 're_test', RESEND_FROM: 'ASPARC <news@asparc.com.au>' };

async function massageSetup(): Promise<{ service: Service; practitioner: Practitioner }> {
  const s = (await listServices()).find((x) => x.slug === 'remedial-massage-60')!;
  const service = (await db().update('services', s.id, { availability: 'available', price_cents: 15000, price_status: 'approved' }))!;
  const practitioner = await db().insert('practitioners', { name: 'John', title: 'Coach', service_ids: [service.id], weekly_hours: ALL_WEEK });
  return { service, practitioner };
}
const booking = (serviceId: string, minutes: number, over: Record<string, unknown> = {}) => ({
  service_id: serviceId,
  start: startAt(minutes),
  full_name: 'Sam Client',
  email: 'sam@example.com',
  phone: '0400 111 222',
  consent_contact: true,
  ...over,
});
const owner = () => adminCookie('owner');
async function addCode(body: Record<string, unknown>) {
  const r = await codesPOST(req('/api/admin/marketing/codes', { cookie: await owner(), body: { description: 'Bundoora launch', discount_type: 'amount', discount_value: 2000, ...body } }));
  assert.equal(r.status, 201, await r.clone().text());
  return (await r.json()).code;
}

describe('Marketing – attribution and tracked links', () => {
  beforeEach(() => freshDb());

  it('reads campaign tags and ad clicks from the landing URL, and ignores junk cookies', () => {
    const a = fromLandingUrl(new URL('https://www.asparc.com.au/book?utm_source=Instagram&utm_medium=social&utm_campaign=bundoora-launch'))!;
    assert.deepEqual([a.source, a.medium, a.campaign, a.landing], ['instagram', 'social', 'bundoora-launch', '/book']);
    const g = fromLandingUrl(new URL('https://www.asparc.com.au/?gclid=abc123'))!;
    assert.equal(channelOf(g), 'Google Ads');
    assert.equal(JSON.stringify(g).includes('abc123'), false, 'the click id itself is not kept');
    assert.equal(fromLandingUrl(new URL('https://www.asparc.com.au/about')), null);
    assert.equal(decodeAttribution('%7Bbad'), null);
    const old = encodeURIComponent(JSON.stringify({ ...a, at: new Date(Date.now() - 40 * 86400_000).toISOString() }));
    assert.equal(decodeAttribution(old), null, 'older than 30 days');
    assert.equal(channelOf(null), 'Direct / not tracked');
  });

  it('only lets a link point at a page on this site', () => {
    assert.equal(LinkInput.safeParse({ slug: 'x1', name: 'Flyer', channel: 'flyer_qr', destination: 'https://evil.example' }).success, false);
    assert.equal(LinkInput.safeParse({ slug: 'x1', name: 'Flyer', channel: 'flyer_qr', destination: '//evil.example' }).success, false);
    assert.equal(LinkInput.safeParse({ slug: 'x1', name: 'Flyer', channel: 'flyer_qr', destination: '/book' }).success, true);
  });

  it('/go/<slug> counts the click, tags the page and starts the 30-day cookie; enquiries carry it', async () => {
    const r = await linksPOST(req('/api/admin/marketing/links', { cookie: await owner(), body: { slug: 'flyer', name: 'Flyer QR', channel: 'flyer_qr', campaign: 'Bundoora Launch', destination: '/book' } }));
    assert.equal(r.status, 201);
    const go = await goGET(req('/go/flyer'), { params: Promise.resolve({ slug: 'flyer' }) });
    assert.equal(go.status, 302);
    const loc = go.headers.get('location')!;
    assert.match(loc, /^\/book\?utm_source=flyer&utm_medium=qr&utm_campaign=bundoora-launch&asparc_link=flyer$/);
    const cookie = go.headers.get('set-cookie')!.split(';')[0];
    assert.match(cookie, /^asparc_src=/);
    assert.equal((await db().findOne('marketing_links', { slug: 'flyer' }))!.clicks, 1);

    const unknown = await goGET(req('/go/nope'), { params: Promise.resolve({ slug: 'nope' }) });
    assert.equal(unknown.headers.get('location'), '/');

    const e = await enquiryPOST(req('/api/enquiries', { body: validEnquiry(), headers: { cookie } }));
    assert.equal(e.status, 201);
    const lead = (await db().list('leads'))[0];
    assert.equal(lead.attribution?.link, 'flyer');
    assert.equal(lead.attribution?.campaign, 'bundoora-launch');

    const res = await (await resultsGET(req('/api/admin/marketing/results?days=30', { cookie: await owner() }))).json();
    assert.deepEqual(res.channels.map((c: { channel: string; enquiries: number }) => [c.channel, c.enquiries]), [['Flyer / QR code', 1]]);
    assert.equal(res.links[0].clicks, 1);
  });

  it('is for owners and managers only', async () => {
    assert.equal((await overviewGET(req('/api/admin/marketing', { cookie: await adminCookie('staff') }))).status, 403);
    assert.equal((await overviewGET(req('/api/admin/marketing', { cookie: await adminCookie('manager') }))).status, 200);
  });
});

describe('Marketing – offer codes on online bookings', () => {
  beforeEach(() => freshDb());

  it('checks a code, saves the discounted price on the booking and counts the use', async () => {
    const { service } = await massageSetup();
    await addCode({ code: 'bundoora20', service_slugs: ['remedial-massage-60'], max_uses: 1 });
    assert.equal(applyDiscount(15000, { discount_type: 'percent', discount_value: 15 }), 12750);

    const check = await (await promoPOST(req('/api/bookings/promo', { body: { code: 'BUNDOORA20', service_id: service.id } }))).json();
    assert.equal(check.ok, true);
    assert.equal(check.final_cents, 13000);

    const r = await bookPOST(req('/api/bookings', { body: booking(service.id, 600, { promo_code: 'bundoora20' }) }));
    assert.equal(r.status, 201, await r.clone().text());
    const body = await r.json();
    assert.equal(body.price_cents, 13000);
    assert.equal(body.list_price_cents, 15000);
    const appt = (await db().list('appointments'))[0];
    assert.equal(appt.final_price_cents, 13000);
    assert.equal(appt.promo_code, 'BUNDOORA20');
    assert.match(appt.price_note!, /BUNDOORA20/);
    assert.equal((await db().findOne('promo_codes', { code: 'BUNDOORA20' }))!.uses, 1);

    // Used up: the next booking with it is refused and nothing is saved.
    const again = await bookPOST(req('/api/bookings', { body: booking(service.id, 720, { email: 'b@example.com', promo_code: 'BUNDOORA20' }) }));
    assert.equal(again.status, 422);
    assert.match((await again.json()).fields.promo_code, /fully claimed/);
    assert.equal((await db().list('appointments')).length, 1);
  });

  it('refuses unknown, expired, wrong-service and repeat-visit codes', async () => {
    const { service } = await massageSetup();
    const check = async (code: string, email?: string) => (await (await promoPOST(req('/api/bookings/promo', { body: { code, service_id: service.id, email } }))).json()).message;
    assert.match(await check('NOPE1'), /isn’t valid/);
    await addCode({ code: 'OLD', ends_on: addDays(melbourneDate(), -1) });
    assert.match(await check('OLD'), /expired/);
    await addCode({ code: 'PTONLY', service_slugs: ['personal-training'] });
    assert.match(await check('PTONLY'), /doesn’t apply/);
    await addCode({ code: 'FIRST', first_visit_only: true });
    assert.equal((await bookPOST(req('/api/bookings', { body: booking(service.id, 600) }))).status, 201);
    assert.match(await check('FIRST', 'sam@example.com'), /first visits only/);
    assert.equal((await (await promoPOST(req('/api/bookings/promo', { body: { code: 'FIRST', service_id: service.id, email: 'new@example.com' } }))).json()).ok, true);
  });
});

describe('Marketing – news emails', () => {
  beforeEach(() => freshDb({ ...RESEND, MARKETING_EMAIL_DAILY_CAP: '2' }));

  async function people() {
    const now = new Date().toISOString();
    for (const [i, consent] of [[1, true], [2, true], [3, true], [4, false]] as const)
      await db().insert('customers', { full_name: `Person ${i}`, email: `p${i}@example.com`, consent_contact: true, consent_marketing: consent, consent_marketing_at: consent ? now : null });
  }

  it('sends only to people who opted in, with unsubscribe links, a daily cap and resume', async () => {
    await people();
    let batches: FetchCall[] = [];
    batches = mockFetch([
      [/POST https:\/\/api\.resend\.com\/emails\/batch/, (c) => ({ body: { data: (c.body as unknown[]).map((_, i) => ({ id: `em_${i}` })) } })],
      [/POST https:\/\/api\.resend\.com\/emails$/, () => ({ body: { id: 'em_test' } })],
    ]);
    const cookie = await owner();
    const c = (await (await campaignsPOST(req('/api/admin/marketing/campaigns', { cookie, body: { name: 'Open', subject: 'We’re open, {first_name}', heading: 'Now open in Bundoora', body: 'Hi {first_name},\n\n- Remedial massage\n- **Strength** training\n\n[Book](/book)', cta_label: 'Book', cta_url: '/go/news' } }))).json()).campaign;

    const preview = await (await campaignActionPOST(req('/x', { cookie, body: { action: 'preview' } }), { params: Promise.resolve({ id: c.id }) })).json();
    assert.equal(preview.recipients, 3);
    assert.match(preview.html, /<li[^>]*>Remedial massage<\/li>/);
    assert.match(preview.html, /Unsubscribe/);
    assert.match(preview.html, /104\/12 Ormond Blvd, Bundoora/);

    // Count changed since the screen loaded → asked to confirm again.
    assert.equal((await campaignActionPOST(req('/x', { cookie, body: { action: 'send', confirm_count: 5 } }), { params: Promise.resolve({ id: c.id }) })).status, 409);

    const sent = await (await campaignActionPOST(req('/x', { cookie, body: { action: 'send', confirm_count: 3 } }), { params: Promise.resolve({ id: c.id }) })).json();
    assert.equal(sent.sent, 2);
    assert.equal(sent.remaining, 1, 'daily cap of 2');
    const batch = batches.find((b) => b.url.endsWith('/emails/batch'))!.body as { to: string[]; subject: string; headers: Record<string, string>; html: string }[];
    const firstTwo = batch.map((b) => b.to[0]);
    assert.equal(firstTwo.length, 2);
    assert.ok(firstTwo.every((e) => ['p1@example.com', 'p2@example.com', 'p3@example.com'].includes(e)));
    assert.match(batch[0].subject, /We’re open, Person/);
    assert.match(batch[0].headers['List-Unsubscribe'], /^<https:\/\/www\.asparc\.com\.au\/api\/unsubscribe\?t=m\./);
    assert.equal(batch[0].headers['List-Unsubscribe-Post'], 'List-Unsubscribe=One-Click');
    assert.ok(!batches.some((b) => JSON.stringify(b.body).includes('p4@example.com')), 'never to people without marketing consent');

    // The person still waiting unsubscribes before the rest goes out → skipped, campaign completes.
    const waitingEmail = ['p1@example.com', 'p2@example.com', 'p3@example.com'].find((e) => !firstTwo.includes(e))!;
    const p3 = (await db().findOne('customers', { email: waitingEmail }))!;
    const one = await unsubPOST(new Request(`http://localhost/api/unsubscribe?t=${encodeURIComponent(unsubscribeToken('marketing', p3.id))}`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'List-Unsubscribe=One-Click' }));
    assert.equal(one.status, 200);
    assert.equal((await db().get('customers', p3.id))!.consent_marketing, false);
    const more = await (await campaignActionPOST(req('/x', { cookie, body: { action: 'continue' } }), { params: Promise.resolve({ id: c.id }) })).json();
    assert.equal(more.remaining, 0);
    assert.equal(more.campaign.status, 'sent');
    assert.equal(more.campaign.sent_count, 2);
  });

  it('formats links safely and signs unsubscribe tokens', () => {
    const html = formatBody('<script>x</script> [hi](javascript:alert(1)) [ok](/book)', 'https://www.asparc.com.au');
    assert.ok(!html.includes('<script>'));
    assert.ok(!html.includes('href="javascript'));
    assert.match(html, /href="https:\/\/www\.asparc\.com\.au\/book"/);
    const id = '11111111-1111-4111-8111-111111111111';
    assert.deepEqual(verifyUnsubscribeToken(unsubscribeToken('reviews', id)), { kind: 'reviews', customerId: id });
    assert.equal(verifyUnsubscribeToken(unsubscribeToken('reviews', id).replace(/.$/, 'x')), null);
    assert.equal(verifyUnsubscribeToken(`m.${id}.forged`), null);
  });
});

describe('Marketing – Google review requests', () => {
  beforeEach(() => freshDb(RESEND));

  it('needs a real Google link, sends once per visit, and honours opt-outs', async () => {
    const cookie = await owner();
    assert.equal((await reviewsPUT(req('/x', { method: 'PUT', cookie, body: { enabled: true, google_review_url: '' } }))).status, 422);
    assert.equal((await reviewsPUT(req('/x', { method: 'PUT', cookie, body: { enabled: true, google_review_url: 'https://example.com/fake' } }))).status, 422);
    assert.equal((await reviewsPUT(req('/x', { method: 'PUT', cookie, body: { enabled: true, google_review_url: 'https://g.page/r/ABC123/review' } }))).status, 200);

    const { service, practitioner } = await massageSetup();
    const ended = new Date(Date.now() - 20 * 3600_000);
    const mk = async (name: string, over: Record<string, unknown> = {}) => {
      const c = await db().insert('customers', { full_name: name, email: `${name.toLowerCase()}@example.com`, consent_contact: true, ...over });
      return db().insert('appointments', { practitioner_id: practitioner.id, service_id: service.id, service_name: service.name, customer_id: c.id, starts_at: new Date(ended.getTime() - 3600_000).toISOString(), ends_at: ended.toISOString(), blocked_until: ended.toISOString(), status: 'confirmed', source: 'website' });
    };
    await mk('Ana');
    await mk('Ben', { review_opt_out: true });
    const sent: FetchCall[] = mockFetch([[/POST https:\/\/api\.resend\.com\/emails$/, () => ({ body: { id: 'em_1' } })]]);

    const first = await runReviewRequests();
    assert.equal(first.sent, 1);
    assert.equal(sent.length, 1);
    const email = sent[0].body as { to: string[]; html: string; headers: Record<string, string> };
    assert.deepEqual(email.to, ['ana@example.com']);
    assert.match(email.html, /https:\/\/g\.page\/r\/ABC123\/review/);
    assert.match(email.headers['List-Unsubscribe'], /t=r\./);
    assert.doesNotMatch(email.html, /discount|free|win|prize/i, 'no incentives');

    assert.equal((await runReviewRequests()).sent, 0, 'never twice for the same visit');
    const ben = (await db().findOne('customers', { email: 'ben@example.com' }))!;
    const benVisit = (await db().list('appointments', { eq: { customer_id: ben.id } }))[0];
    const manual = await reviewsPOST(req('/x', { cookie, body: { appointment_id: benVisit.id } }));
    assert.equal(manual.status, 422);
    assert.match((await manual.json()).error, /Turned off review requests/);
  });
});

describe('Marketing – social planner', () => {
  beforeEach(() => freshDb());
  it('adds the six-week launch ideas linked to the launch links', async () => {
    const cookie = await owner();
    await linksPOST(req('/x', { cookie, body: { starter: true } }));
    const r = await (await postsPOST(req('/x', { cookie, body: { starter_from: '2026-12-21' } }))).json();
    assert.equal(r.posts.length, 14);
    assert.equal(r.posts[0].post_date, '2026-12-21');
    assert.ok(r.posts.every((p: { status: string }) => p.status === 'idea'));
    assert.ok(r.posts.filter((p: { link_id: string | null }) => p.link_id).length >= 12);
  });
});
