import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { PATCH as postPATCH } from '../app/api/admin/marketing/posts/[id]/route';
import { GET as botGET, POST as botPOST, PUT as botPUT } from '../app/api/admin/marketing/bot/route';
import { PUT as spendPUT } from '../app/api/admin/marketing/spend/route';
import { db } from '../lib/db';
import { runCampaignBot } from '../lib/marketing/bot';
import { weekStart } from '../lib/marketing/bot-report';
import { writeLocal } from '../lib/storage/files';
import { addDays, melbourneDate } from '../lib/time/melbourne';
import { adminCookie, ctx, freshDb, mockFetch, req, type FetchCall } from './helpers';

const ENV = { RESEND_API_KEY: 're_test', RESEND_FROM: 'ASPARC <bot@asparc.com.au>', NOTIFY_EMAIL_TO: 'johnny@example.com', OPENAI_API_KEY: 'sk-test' };
const today = melbourneDate();

/** OpenAI answers depend on what was asked; Resend and Meta just say yes. */
function mocks() {
  return mockFetch([
    [
      /api\.openai\.com/,
      (c) => {
        const text = JSON.stringify(c.body);
        const content = text.includes('caption')
          ? JSON.stringify({ caption: 'Now open in Bundoora. Book online.', hashtags: '#Bundoora #ASPARC' })
          : text.includes('news email')
            ? JSON.stringify({ subject: 'News from ASPARC', preheader: 'What’s on', heading: 'Hello from Bundoora', body: 'Hi {first_name},\n\nWe are open.\n\nThe ASPARC team', cta_label: 'Book online' })
            : 'Keep posting three times a week.\nEnter your ad spend.\nAsk new clients how they found you.';
        return { body: { choices: [{ message: { role: 'assistant', content } }] } };
      },
    ],
    [/api\.resend\.com\/emails$/, () => ({ body: { id: 'em_1' } })],
    [/graph\.facebook\.com\/v26\.0\/ig123\/media$/, () => ({ body: { id: 'container1' } })],
    [/graph\.facebook\.com\/v26\.0\/ig123\/media_publish/, () => ({ body: { id: 'media1' } })],
    [/graph\.facebook\.com\/v26\.0\/media1/, () => ({ body: { permalink: 'https://www.instagram.com/p/abc/' } })],
  ]);
}
const emails = (calls: FetchCall[]) => calls.filter((c) => c.url.endsWith('api.resend.com/emails')).map((c) => c.body as { to: string[]; subject: string; html: string; text: string });
const turnOn = async (over: Record<string, unknown> = {}) =>
  botPUT(req('/x', { method: 'PUT', cookie: await adminCookie('owner'), body: { enabled: true, draft_days_ahead: 7, news_every_days: 14, auto_publish_instagram: false, auto_publish_facebook: false, monday_report: true, alerts: true, report_email: '', ...over } }));
const post = (over: Record<string, unknown> = {}) => db().insert('social_posts', { post_date: addDays(today, 2), channel: 'instagram', format: 'reel', title: 'Clinic walk-through', notes: 'Film the clinic', ...over });

describe('Campaign bot', () => {
  beforeEach(() => freshDb(ENV));

  it('does nothing while switched off', async () => {
    const calls = mocks();
    await post();
    const r = await runCampaignBot();
    assert.equal(r.enabled, false);
    assert.equal(calls.length, 0);
  });

  it('drafts captions and the news email, asks for approval, and never drafts twice', async () => {
    const calls = mocks();
    await turnOn();
    const p = await post();
    await post({ title: 'Too far ahead', post_date: addDays(today, 20) });
    await db().insert('customers', { full_name: 'Sub Scriber', email: 'sub@example.com', consent_contact: true, consent_marketing: true, consent_marketing_at: new Date().toISOString() });

    const r = await runCampaignBot();
    assert.equal(r.drafted_posts, 1);
    assert.equal(r.drafted_email, true);
    const drafted = (await db().get('social_posts', p.id))!;
    assert.equal(drafted.status, 'draft', 'waits for approval');
    assert.match(drafted.caption, /Bundoora/);
    assert.ok(drafted.bot_drafted_at);
    const campaign = (await db().list('email_campaigns'))[0];
    assert.equal(campaign.status, 'draft', 'never sent by the bot');
    assert.equal(campaign.created_by, 'campaign bot');
    const sent = emails(calls);
    assert.equal(sent.length, 1);
    assert.deepEqual(sent[0].to, ['johnny@example.com']);
    assert.match(sent[0].subject, /2 drafts waiting for your OK/);
    assert.equal(sent.some((e) => e.to.includes('sub@example.com')), false, 'nothing to clients');

    const again = await runCampaignBot();
    assert.equal(again.drafted_posts, 0);
    assert.equal(again.drafted_email, false, 'one news draft at a time');
  });

  it('emails a copy-ready pack on the day for approved posts, once', async () => {
    const calls = mocks();
    await turnOn();
    const link = await db().insert('marketing_links', { slug: 'ig', name: 'IG bio', channel: 'instagram', destination: '/' });
    const p = await post({ post_date: today, caption: 'Come and train.', hashtags: '#ASPARC', status: 'draft', link_id: link.id, channel: 'facebook', format: 'post' });
    const unapproved = await post({ post_date: today, title: 'Not approved', caption: 'x', status: 'draft' });

    const ok = await postPATCH(req('/x', { method: 'PATCH', cookie: await adminCookie('owner'), body: { status: 'ready' } }), ctx(p.id));
    assert.equal(ok.status, 200);
    assert.ok((await ok.json()).post.approved_at);

    const r = await runCampaignBot();
    assert.equal(r.packed, 1);
    const pack = emails(calls).find((e) => /Today's post/.test(e.subject))!;
    assert.match(pack.text, /Come and train\./);
    assert.match(pack.text, /https:\/\/www\.asparc\.com\.au\/go\/ig/);
    assert.doesNotMatch(pack.text, /Not approved/);
    assert.ok((await db().get('social_posts', p.id))!.pack_sent_at);
    assert.ok(!(await db().get('social_posts', unapproved.id))!.pack_sent_at);
    assert.equal((await runCampaignBot()).packed, 0, 'not sent twice');
  });

  it('publishes an approved Instagram post with a photo when connected and switched on', async () => {
    freshDb({ ...ENV, META_IG_USER_ID: 'ig123', META_PAGE_ID: 'page1', META_PUBLISH_TOKEN: 'tok' });
    const calls = mocks();
    await turnOn({ auto_publish_instagram: true });
    const p = await post({ post_date: today, format: 'image', caption: 'Open now.', status: 'ready', approved_at: new Date().toISOString() });
    const path = `marketing/posts/${p.id}/photo.jpg`;
    await writeLocal(path, Buffer.from('jpeg'));
    await db().update('social_posts', p.id, { media_path: path });

    const r = await runCampaignBot();
    assert.equal(r.published, 1);
    const after = (await db().get('social_posts', p.id))!;
    assert.equal(after.status, 'posted');
    assert.equal(after.posted_url, 'https://www.instagram.com/p/abc/');
    const create = calls.find((c) => c.url.endsWith('/ig123/media'))!;
    assert.match(String(create.body), /caption=Open\+now\./);
    assert.match(String(create.body), /image_url=/);
  });

  it('sends the Monday report once, with cost per booking from entered ad spend', async () => {
    const calls = mocks();
    await turnOn();
    const monday = addDays(weekStart(today), 7);
    const now = new Date(`${monday}T00:30:00Z`); // 11:30 am Monday in Melbourne
    const lastWeek = addDays(monday, -7);
    const cookie = await adminCookie('owner');
    assert.equal((await spendPUT(req('/x', { method: 'PUT', cookie, body: { week_start: addDays(lastWeek, 1), google_ads_cents: 1, meta_ads_cents: null } }))).status, 422, 'weeks start on Monday');
    assert.equal((await spendPUT(req('/x', { method: 'PUT', cookie, body: { week_start: lastWeek, google_ads_cents: 10500, meta_ads_cents: 7000 } }))).status, 200);

    const r = await runCampaignBot({ now });
    assert.equal(r.report, true);
    const report = emails(calls).find((e) => /Weekly marketing report/.test(e.subject))!;
    assert.match(report.text, /Google Ads: \$105 spent/);
    assert.match(report.text, /Meta ads: \$70 spent/);
    assert.match(report.text, /Keep posting three times a week/);
    assert.equal((await runCampaignBot({ now })).report, false, 'once per Monday');
  });

  it('alerts once when an offer code is about to end, and is for owners and managers only', async () => {
    const calls = mocks();
    await turnOn();
    await db().insert('promo_codes', { code: 'BUNDOORA20', description: 'Launch', discount_type: 'amount', discount_value: 2000, ends_on: addDays(today, 1) });
    assert.equal((await runCampaignBot()).alerts, 1);
    assert.match(emails(calls).find((e) => /Heads up|BUNDOORA20/.test(e.subject + e.text))!.text, /BUNDOORA20 ends/);
    assert.equal((await runCampaignBot()).alerts, 0);

    assert.equal((await botGET(req('/x', { cookie: await adminCookie('staff') }))).status, 403);
    const g = await (await botGET(req('/x', { cookie: await adminCookie('owner') }))).json();
    assert.equal(g.ready, true);
    assert.ok(g.events.some((e: { kind: string }) => e.kind === 'alert'));
    assert.equal((await botPOST(req('/x', { cookie: await adminCookie('manager'), body: { action: 'run' } }))).status, 200);
  });
});
