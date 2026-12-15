import { isOpenAIConfigured, chatCompletion } from '../ai/openai';
import { db } from '../db';
import { escapeHtml } from '../integrations/resend';
import { addDays, melbourneDate } from '../time/melbourne';
import { marketingResults } from './results';

/** Monday of the Melbourne week containing `ymd`. */
export const weekStart = (ymd: string) => addDays(ymd, -((new Date(`${ymd}T00:00:00Z`).getUTCDay() + 6) % 7));

const money = (c: number) => `$${(c / 100).toLocaleString('en-AU', { minimumFractionDigits: c % 100 ? 2 : 0, maximumFractionDigits: 2 })}`;
const change = (now: number, before: number) => (now === before ? 'same as the week before' : `${now > before ? 'up' : 'down'} from ${before}`);

/**
 * The Monday report: last week against the week before, progress on the six-week targets,
 * cost per booking from the ad spend Johnny typed in, and a few suggestions. The suggestions
 * are written from these numbers only (by AI when it's set up, otherwise by simple rules).
 */
export async function buildWeeklyReport(now = new Date()) {
  const today = melbourneDate(now);
  const lastWeek = addDays(weekStart(today), -7);
  const weekLabel = `${lastWeek} to ${addDays(lastWeek, 6)}`;
  const r7 = await marketingResults(7, now.getTime());
  const r14 = await marketingResults(14, now.getTime());
  const r42 = await marketingResults(42, now.getTime());
  const prev = (k: keyof typeof r7.totals) => (r14.totals[k] as number) - (r7.totals[k] as number);

  const spend = await db().list('ad_spend', { eq: { week_start: lastWeek }, limit: 10 });
  const spendOf = (ch: 'google_ads' | 'meta_ads') => spend.find((s) => s.channel === ch)?.amount_cents ?? null;
  const resultsFor = (labels: string[]) => r7.channels.filter((c) => labels.includes(c.channel)).reduce((n, c) => ({ e: n.e + c.enquiries, b: n.b + c.bookings }), { e: 0, b: 0 });
  const ads = [
    { name: 'Google Ads', cents: spendOf('google_ads'), got: resultsFor(['Google Ads']) },
    { name: 'Meta ads', cents: spendOf('meta_ads'), got: resultsFor(['Instagram / Meta ads', 'Facebook / Meta ads']) },
  ];
  const adLines = ads.map((a) =>
    a.cents == null
      ? `${a.name}: spend not entered yet`
      : `${a.name}: ${money(a.cents)} spent → ${a.got.e} enquiries, ${a.got.b} online bookings${a.got.b ? ` (${money(Math.round(a.cents / a.got.b))} per booking)` : a.cents > 0 ? ' (no bookings yet)' : ''}`,
  );

  const posts = await db().list('social_posts', { limit: 1000 });
  const postedLast = posts.filter((p) => p.status === 'posted' && p.post_date >= lastWeek && p.post_date < weekStart(today)).length;
  const thisWeek = posts.filter((p) => p.post_date >= weekStart(today) && p.post_date < addDays(weekStart(today), 7));
  const waiting = posts.filter((p) => p.status === 'draft' && p.post_date >= today).length;

  const t = r7.totals;
  const lines = [
    `Enquiries: ${t.enquiries} (${change(t.enquiries, prev('enquiries'))})`,
    `Online bookings: ${t.online_bookings} (${change(t.online_bookings, prev('online_bookings'))}), ${t.first_sessions} first sessions, ${money(t.booked_value_cents)} booked`,
    `Review requests sent: ${t.reviews_requested} · News emails sent: ${t.emails_sent} · New news sign-ups: ${t.new_optins}`,
    `Posts published last week: ${postedLast} · Planned this week: ${thisWeek.length} · Waiting for your OK: ${waiting}`,
  ];
  const sixWeeks = [
    `Enquiries + online bookings: ${r42.totals.enquiries + r42.totals.online_bookings} of ${r42.targets.enquiries_and_bookings}`,
    `First sessions: ${r42.totals.first_sessions} of ${r42.targets.first_sessions}`,
    `Review requests sent: ${r42.totals.reviews_requested} (target ${r42.targets.reviews} reviews – check the count on Google)`,
    `News subscribers: ${r42.totals.subscribers} (target ${r42.targets.email_optins} sign-ups)`,
  ];
  const channels = r7.channels.map((c) => `${c.channel}: ${c.enquiries} enquiries, ${c.bookings} bookings`);
  const facts = [...lines, ...adLines, ...channels, ...sixWeeks].join('\n');
  const tips = await suggestions(facts, ads.some((a) => a.cents == null), waiting, thisWeek.length);

  const ul = (items: string[]) => `<ul style="padding-left:20px;margin:0 0 16px">${items.map((i) => `<li style="margin:0 0 6px">${escapeHtml(i)}</li>`).join('')}</ul>`;
  const h = (s: string) => `<h2 style="font-size:15px;margin:18px 0 8px;color:#14519C">${escapeHtml(s)}</h2>`;
  const html = [
    h('Last week'),
    ul(lines),
    h('Ads'),
    ul(adLines),
    channels.length ? h('Where people came from') + ul(channels) : '',
    h('Six-week launch targets (last 42 days)'),
    ul(sixWeeks),
    h('Suggestions for this week'),
    ul(tips),
  ].join('');
  const text = ['LAST WEEK', ...lines, '', 'ADS', ...adLines, '', 'WHERE PEOPLE CAME FROM', ...(channels.length ? channels : ['None tracked']), '', 'SIX-WEEK TARGETS', ...sixWeeks, '', 'SUGGESTIONS', ...tips.map((x) => `- ${x}`)].join('\n');
  return { weekLabel, html, text, lines, adLines, tips };
}

async function suggestions(facts: string, spendMissing: boolean, waiting: number, planned: number): Promise<string[]> {
  const basic = [
    ...(spendMissing ? ['Enter last week’s Google and Meta ad spend in Marketing → Campaign bot so the bot can work out cost per booking.'] : []),
    ...(waiting ? [`Approve or edit the ${waiting} draft post${waiting === 1 ? '' : 's'} waiting in Marketing → Campaign bot.`] : []),
    ...(planned < 2 ? ['Plan at least two posts this week in the Social planner – the bot will write the captions.'] : []),
    'Ask every walk-in and phone enquiry how they heard about ASPARC, and note it on the lead.',
  ];
  if (!isOpenAIConfigured()) return basic.slice(0, 4);
  try {
    const msg = await chatCompletion(
      [
        {
          role: 'system',
          content:
            'You advise ASPARC, a small sports performance clinic in Bundoora, Melbourne, on its marketing. Give exactly 3 short, practical suggestions for this week, one per line, no numbering. Base them ONLY on the numbers given. Never invent figures, competitors or results. If the numbers are too small to draw conclusions, say what to keep doing and what to measure. Australian English. Never suggest discounts for reviews or asking only happy clients for reviews.',
        },
        { role: 'user', content: facts },
      ],
      [],
    );
    const ai = (msg.content ?? '').split('\n').map((l) => l.replace(/^[-•*\d.)\s]+/, '').trim()).filter((l) => l.length > 10).slice(0, 3);
    return ai.length ? [...ai, ...basic.slice(0, spendMissing ? 1 : 0)] : basic;
  } catch {
    return basic;
  }
}
