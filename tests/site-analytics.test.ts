import assert from 'node:assert/strict';
import { test } from 'node:test';
import { POST } from '../app/api/t/route';
import { classifySource, cleanPath, websiteStats } from '../lib/analytics/site';
import { db } from '../lib/db';
import { buildDailySummary, renderSummaryText } from '../lib/reports/daily-summary';
import { freshDb } from './helpers';

const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1';
const beacon = (body: unknown, ua = UA) => new Request('https://www.asparc.com.au/api/t', { method: 'POST', body: JSON.stringify(body), headers: { 'user-agent': ua, 'content-type': 'text/plain', 'x-forwarded-for': `10.0.0.${Math.floor(Math.random() * 200)}` } });

test('sources and paths', () => {
  assert.equal(classifySource('', 'www.google.com.au'), 'Google');
  assert.equal(classifySource('', 'l.instagram.com'), 'Instagram');
  assert.equal(classifySource('email', 'mail.google.com'), 'Email');
  assert.equal(classifySource('asparc-training', ''), 'ASPARC app & reports');
  assert.equal(classifySource('', ''), 'Direct');
  assert.equal(classifySource('', 'www.asparc.com.au'), 'Direct');
  assert.equal(classifySource('', 'news.example.org'), 'news.example.org');
  assert.equal(cleanPath('/clinic?utm_source=x'), '/clinic');
  assert.equal(cleanPath('/admin/clients'), null);
  assert.equal(cleanPath('/report/performance/abc'), null);
  assert.equal(cleanPath('/members/training'), '/members');
});

test('beacon counts views and clicks anonymously, ignores bots and bad input', async () => {
  freshDb();
  assert.equal((await POST(beacon({ k: 'view', p: '/', r: 'www.google.com', d: 'mobile', v: true }))).status, 204);
  await POST(beacon({ k: 'view', p: '/clinic', r: 'www.google.com', d: 'mobile', v: false }));
  await POST(beacon({ k: 'view', p: '/book', u: 'instagram', d: 'desktop', v: true }));
  await POST(beacon({ k: 'book_click', p: '/clinic', d: 'mobile' }));
  await POST(beacon({ k: 'call_click', p: '/contact', d: 'mobile' }));
  await POST(beacon({ k: 'view', p: '/', d: 'mobile', v: true }, 'Googlebot/2.1'));
  await POST(beacon({ k: 'view', p: '/admin', d: 'mobile', v: true }));
  await POST(beacon({ k: 'hack', p: '/' }));
  assert.equal((await POST(new Request('https://x/api/t', { method: 'POST', body: 'not json', headers: { 'user-agent': UA } }))).status, 204);
  const rows = await db().list('site_events', { limit: 100 });
  assert.equal(rows.length, 5);
  assert.ok(rows.every((r) => !('ip' in r) && !('user_agent' in r)));

  const s = await websiteStats(new Date(Date.now() - 3600_000).toISOString(), new Date(Date.now() + 3600_000).toISOString());
  assert.equal(s.visitors, 2);
  assert.equal(s.pageViews, 3);
  assert.equal(s.bookClicks, 1);
  assert.equal(s.bookingPageViews, 1);
  assert.equal(s.callClicks, 1);
  assert.equal(s.mobileShare, 50);
  assert.deepEqual(s.sources.map((x) => x.label).sort(), ['Google', 'Instagram']);
});

test('daily summary includes the website section', async () => {
  freshDb();
  await POST(beacon({ k: 'view', p: '/', r: 'www.google.com', d: 'mobile', v: true }));
  await POST(beacon({ k: 'book_click', p: '/', d: 'mobile' }));
  const ymd = new Intl.DateTimeFormat('en-CA', { timeZone: 'Australia/Melbourne' }).format(new Date());
  const s = await buildDailySummary(ymd);
  assert.equal(s.website?.visitors, 1);
  assert.equal(s.website?.bookClicks, 1);
  const text = renderSummaryText(s);
  assert.match(text, /Website visitors: 1/);
  assert.match(text, /Book online clicks: 1/);
  assert.match(text, /Google 1/);
});
