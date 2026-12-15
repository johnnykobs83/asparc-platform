import { env } from '../config/env';
import { db } from '../db';
import type { EmailCampaign, SocialPost } from '../db/types';
import { mediaKind, metaPublishing, publishFacebook, publishInstagram } from '../integrations/meta-publish';
import { emailLayout, escapeHtml, isResendConfigured, sendEmail } from '../integrations/resend';
import { isOpenAIConfigured } from '../ai/openai';
import { signedUrl } from '../storage/files';
import { addDays, melbourneDate } from '../time/melbourne';
import { draftCaption, draftEmail } from './ai';
import { alreadyDone, botRecipients, getBotSettings, logBot, type BotSettings } from './bot-settings';
import { buildWeeklyReport } from './bot-report';
import { audience } from './email';

/**
 * The campaign bot. Runs every morning from the marketing cron (about 9:30 am Melbourne).
 *  1. Writes captions for planned posts in the next week (they wait for Johnny's OK).
 *  2. Drafts the fortnightly news email (waits for Johnny's OK; never sent by the bot).
 *  3. On a post's day: publishes approved posts to Instagram/Facebook when that's switched on and
 *     connected, otherwise emails Johnny a copy-ready pack (caption, link, hashtags, media).
 *  4. Mondays: the weekly report. Any day: alerts (each sent once).
 * Every client-facing step needs an approval recorded in the dashboard first.
 */
const DASH = () => `${env.siteUrl}/admin/marketing?tab=bot`;
const MAX_DRAFTS_PER_RUN = 6;

async function emailJohnny(settings: BotSettings, subject: string, title: string, html: string, text: string, cta = { label: 'Open the campaign bot', url: DASH() }) {
  const to = botRecipients(settings);
  if (!to.length) return 'no_recipient';
  const r = await sendEmail({ to, subject: `[ASPARC bot] ${subject}`.slice(0, 180), html: emailLayout(title, html, cta), text: `${title}\n\n${text}\n\n${cta.label}: ${cta.url}`, entityType: 'campaign_bot' });
  return r.status;
}

const linkFor = async (p: SocialPost) => {
  if (!p.link_id) return null;
  const l = await db().get('marketing_links', p.link_id);
  return l && l.active ? `${env.siteUrl}/go/${l.slug}` : null;
};

/** 1. Captions for upcoming ideas. */
async function draftUpcomingPosts(settings: BotSettings, today: string): Promise<SocialPost[]> {
  if (!isOpenAIConfigured()) return [];
  const until = addDays(today, settings.draft_days_ahead);
  const posts = (await db().list('social_posts', { orderBy: 'post_date', ascending: true, limit: 1000 }))
    .filter((p) => p.post_date >= today && p.post_date <= until && p.status === 'idea' && !p.caption.trim());
  const drafted: SocialPost[] = [];
  for (const p of posts.slice(0, MAX_DRAFTS_PER_RUN)) {
    try {
      const r = await draftCaption([p.title, p.notes].filter(Boolean).join('. '), p.channel, p.format);
      const u = await db().update('social_posts', p.id, { caption: r.caption, hashtags: r.hashtags || p.hashtags, status: 'draft', bot_drafted_at: new Date().toISOString() });
      if (u) drafted.push(u);
    } catch (e) {
      await logBot('error', `Couldn’t write a caption for “${p.title}”: ${String(e).slice(0, 200)}`);
    }
  }
  if (drafted.length) await logBot('draft', `Wrote ${drafted.length} caption${drafted.length === 1 ? '' : 's'} for approval`, { posts: drafted.map((p) => p.id) });
  return drafted;
}

/** 2. The fortnightly news email draft. */
async function draftNewsEmail(settings: BotSettings, today: string): Promise<EmailCampaign | null> {
  if (!settings.news_every_days || !isOpenAIConfigured()) return null;
  const repo = db();
  const campaigns = await repo.list('email_campaigns', { orderBy: 'created_at', ascending: false, limit: 50 });
  if (campaigns.some((c) => c.status === 'draft')) return null; // one draft at a time
  const cutoff = new Date(Date.now() - settings.news_every_days * 86400_000).toISOString();
  if (campaigns.some((c) => (c.sent_at ?? c.created_at) >= cutoff)) return null;
  if (!(await audience()).length) return null;

  const upcoming = (await repo.list('social_posts', { orderBy: 'post_date', ascending: true, limit: 200 })).filter((p) => p.post_date >= today && p.post_date <= addDays(today, 21)).map((p) => p.title);
  const codes = (await repo.list('promo_codes', { limit: 100 })).filter((c) => c.active && (!c.ends_on || c.ends_on >= today) && (c.max_uses == null || c.uses < c.max_uses));
  const brief = [
    'A short fortnightly update from ASPARC in Bundoora.',
    upcoming.length ? `Topics we are posting about soon: ${upcoming.slice(0, 5).join('; ')}.` : '',
    codes.length ? `Current offer codes (quote exactly, with their conditions): ${codes.map((c) => `${c.code} – ${c.description}${c.ends_on ? `, ends ${c.ends_on}` : ''}${c.first_visit_only ? ', first visit only' : ''}`).join('; ')}.` : 'There is no discount code at the moment; do not invent one.',
    'Invite readers to book online.',
  ].filter(Boolean).join(' ');
  try {
    const d = await draftEmail(brief);
    const news = await repo.findOne('marketing_links', { slug: 'news' });
    const c = await repo.insert('email_campaigns', {
      name: `News – ${today} (bot draft)`,
      subject: d.subject,
      preheader: d.preheader || null,
      heading: d.heading,
      body: d.body,
      cta_label: d.cta_label || 'Book online',
      cta_url: news?.active ? '/go/news' : '/book',
      created_by: 'campaign bot',
      approval_requested_at: new Date().toISOString(),
    });
    await logBot('draft', `Drafted a news email “${c.subject}” for approval`, { campaign: c.id });
    return c;
  } catch (e) {
    await logBot('error', `Couldn’t draft the news email: ${String(e).slice(0, 200)}`);
    return null;
  }
}

/** 3. Today's approved posts: publish where connected and allowed, otherwise a copy-ready pack. */
async function postingDay(settings: BotSettings, today: string) {
  const repo = db();
  const due = (await repo.list('social_posts', { eq: { post_date: today }, limit: 50 })).filter((p) => p.status === 'ready' && !p.published_at && !p.pack_sent_at);
  const meta = metaPublishing();
  const pack: { post: SocialPost; link: string | null; media: string | null; note?: string }[] = [];
  let published = 0;
  for (const p of due) {
    const link = await linkFor(p);
    const kind = mediaKind(p.media_path);
    const media = p.media_path ? await signedUrl(p.media_path, 7 * 86400).catch(() => null) : null;
    const text = [p.caption.trim(), link && p.channel !== 'instagram' ? link : '', p.hashtags.trim()].filter(Boolean).join('\n\n');
    const canIg = p.channel === 'instagram' && settings.auto_publish_instagram && meta.instagram && kind && media && p.format !== 'carousel' && p.format !== 'story';
    const canFb = p.channel === 'facebook' && settings.auto_publish_facebook && meta.facebook;
    if (canIg || canFb) {
      const r = canIg
        ? await publishInstagram({ caption: [p.caption.trim(), link ? 'Link in bio.' : '', p.hashtags.trim()].filter(Boolean).join('\n\n'), mediaUrl: media!, kind: kind! })
        : await publishFacebook({ message: text, mediaUrl: media, kind, link });
      if (r.ok) {
        await repo.update('social_posts', p.id, { status: 'posted', published_at: new Date().toISOString(), posted_url: r.url, publish_error: null });
        await logBot('publish', `Published “${p.title}” to ${p.channel === 'instagram' ? 'Instagram' : 'Facebook'}`, { post: p.id, url: r.url });
        published++;
        continue;
      }
      await repo.update('social_posts', p.id, { publish_error: r.error.slice(0, 300) });
      pack.push({ post: p, link, media, note: `Auto-posting failed (${r.error}) – please post it by hand.` });
      continue;
    }
    pack.push({ post: p, link, media });
  }
  if (pack.length) {
    const html = pack
      .map(({ post: p, link, media, note }) => {
        const copy = [p.caption.trim(), link ?? '', p.hashtags.trim()].filter(Boolean).join('\n\n');
        return `<div style="border:1px solid #dde3ea;border-radius:8px;padding:14px;margin:0 0 14px">
<p style="margin:0 0 6px;font-size:12px;color:#5b6670;text-transform:uppercase">${escapeHtml(p.channel)} · ${escapeHtml(p.format)}</p>
<p style="margin:0 0 10px;font-weight:bold">${escapeHtml(p.title)}</p>
${note ? `<p style="margin:0 0 10px;color:#b45309">${escapeHtml(note)}</p>` : ''}
<pre style="white-space:pre-wrap;font-family:Arial,Helvetica,sans-serif;font-size:14px;background:#F2F5F8;padding:10px;border-radius:6px;margin:0 0 10px">${escapeHtml(copy || '(no caption yet)')}</pre>
${media ? `<p style="margin:0 0 6px"><a href="${media}" style="color:#14519C">Download the photo/video</a> (link works for 7 days)</p>` : p.media_url ? `<p style="margin:0 0 6px"><a href="${escapeHtml(p.media_url)}" style="color:#14519C">Your media link</a></p>` : ''}
${p.channel === 'instagram' && link ? '<p style="margin:0;font-size:12px;color:#5b6670">Instagram doesn’t make links in captions clickable – put the link in your bio or a story link sticker.</p>' : ''}
</div>`;
      })
      .join('');
    const text = pack.map(({ post: p, link }) => `${p.channel.toUpperCase()} – ${p.title}\n${[p.caption.trim(), link ?? '', p.hashtags.trim()].filter(Boolean).join('\n\n')}`).join('\n\n———\n\n');
    const status = await emailJohnny(settings, `Today's post${pack.length === 1 ? '' : 's'}: ${pack.map((x) => x.post.title).join(', ')}`, `Ready to post today (${pack.length})`, `<p>Copy, paste and post. When it's up, mark it as posted in the planner.</p>${html}`, text, { label: 'Open the social planner', url: `${env.siteUrl}/admin/marketing?tab=social` });
    if (status === 'sent') {
      for (const x of pack) await repo.update('social_posts', x.post.id, { pack_sent_at: new Date().toISOString() });
      await logBot('pack', `Emailed today's posting pack (${pack.length} post${pack.length === 1 ? '' : 's'})`, { posts: pack.map((x) => x.post.id) });
    }
  }
  return { published, packed: pack.length };
}

/** 4b. Alerts – each one sent once. */
async function collectAlerts(settings: BotSettings, today: string): Promise<{ key: string; text: string }[]> {
  const repo = db();
  const out: { key: string; text: string }[] = [];
  for (const c of await repo.list('promo_codes', { limit: 200 })) {
    if (!c.active) continue;
    if (c.ends_on && c.ends_on >= today && c.ends_on <= addDays(today, 3)) out.push({ key: `alert:code-ending:${c.id}:${c.ends_on}`, text: `Offer code ${c.code} ends on ${c.ends_on}. Update any posts, ads or flyers that mention it.` });
    if (c.max_uses && c.uses >= Math.ceil(c.max_uses * 0.8)) out.push({ key: `alert:code-uses:${c.id}:${c.uses >= c.max_uses ? 'full' : '80'}`, text: c.uses >= c.max_uses ? `Offer code ${c.code} is fully claimed (${c.uses}/${c.max_uses}). Stop promoting it.` : `Offer code ${c.code} is nearly used up (${c.uses}/${c.max_uses}).` });
  }
  for (const c of await repo.list('email_campaigns', { limit: 50 })) {
    if (c.failed_count > 0) out.push({ key: `alert:email-failed:${c.id}:${c.failed_count}`, text: `${c.failed_count} email${c.failed_count === 1 ? '' : 's'} in “${c.name}” failed to send. Open it and choose Retry failed.` });
  }
  const posts = await repo.list('social_posts', { limit: 1000 });
  for (const p of posts) {
    if (p.publish_error && p.post_date >= addDays(today, -2)) out.push({ key: `alert:publish:${p.id}`, text: `“${p.title}” couldn’t be auto-posted: ${p.publish_error}` });
  }
  const waiting = posts.filter((p) => p.status === 'draft' && p.bot_drafted_at && Date.parse(p.bot_drafted_at) < Date.now() - 3 * 86400_000 && p.post_date >= today);
  if (waiting.length) out.push({ key: `alert:waiting:${today}`, text: `${waiting.length} post${waiting.length === 1 ? ' is' : 's are'} still waiting for your OK – the soonest is “${waiting.sort((a, b) => a.post_date.localeCompare(b.post_date))[0].title}” on ${waiting[0].post_date}.` });
  // Gone quiet: nothing in 7 days after at least 3 in the 14 days before.
  const since7 = new Date(Date.now() - 7 * 86400_000).toISOString();
  const since21 = new Date(Date.now() - 21 * 86400_000).toISOString();
  const leads = await repo.list('leads', { since: since21, limit: 2000 });
  const appts = (await repo.list('appointments', { since: since21, limit: 2000 })).filter((a) => a.source === 'website');
  const recent = leads.filter((l) => l.created_at >= since7).length + appts.filter((a) => a.created_at >= since7).length;
  const before = leads.length + appts.length - recent;
  if (recent === 0 && before >= 3) out.push({ key: `alert:quiet:${addDays(today, -((new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7))}`, text: `No website enquiries or online bookings in the last 7 days (there were ${before} in the two weeks before). Check the website and booking page are working, and that ads are still running.` });
  // Approved for tomorrow on Instagram with auto-posting on, but no photo or video uploaded.
  if (settings.auto_publish_instagram && metaPublishing().instagram) {
    for (const p of posts.filter((x) => x.post_date === addDays(today, 1) && x.status === 'ready' && x.channel === 'instagram' && !mediaKind(x.media_path)))
      out.push({ key: `alert:media:${p.id}`, text: `“${p.title}” is set to auto-post to Instagram tomorrow but has no photo or video uploaded (JPG, PNG or MP4). Upload one, or it will come to you as a copy-ready pack instead.` });
  }
  return out;
}

async function sendAlerts(settings: BotSettings, today: string) {
  if (!settings.alerts) return 0;
  const fresh = [];
  for (const a of await collectAlerts(settings, today)) if (!(await alreadyDone(a.key))) fresh.push(a);
  if (!fresh.length) return 0;
  const status = await emailJohnny(settings, fresh.length === 1 ? fresh[0].text.slice(0, 80) : `${fresh.length} things need a look`, 'Heads up', `<ul style="padding-left:20px;margin:0">${fresh.map((a) => `<li style="margin:0 0 8px">${escapeHtml(a.text)}</li>`).join('')}</ul>`, fresh.map((a) => `- ${a.text}`).join('\n'));
  if (status === 'sent') for (const a of fresh) await logBot('alert', a.text, {}, a.key);
  return status === 'sent' ? fresh.length : 0;
}

export interface BotRunResult {
  enabled: boolean;
  drafted_posts: number;
  drafted_email: boolean;
  published: number;
  packed: number;
  report: boolean;
  alerts: number;
}

/** The daily run. `force` runs it even when switched off (the "Run now" button). */
export async function runCampaignBot(opts: { now?: Date; force?: boolean } = {}): Promise<BotRunResult> {
  const now = opts.now ?? new Date();
  const settings = await getBotSettings();
  const empty: BotRunResult = { enabled: settings.enabled, drafted_posts: 0, drafted_email: false, published: 0, packed: 0, report: false, alerts: 0 };
  if (!settings.enabled && !opts.force) return empty;
  if (!isResendConfigured()) {
    await logBot('error', 'Email isn’t set up, so the bot can’t reach you. Nothing was done.');
    return empty;
  }
  const today = melbourneDate(now);
  const posts = await draftUpcomingPosts(settings, today);
  const campaign = await draftNewsEmail(settings, today);
  if (posts.length || campaign) {
    const items = [
      ...posts.map((p) => `${p.post_date} · ${p.channel} – ${p.title}`),
      ...(campaign ? [`News email – “${campaign.subject}” to ${(await audience()).length} subscribers`] : []),
    ];
    const status = await emailJohnny(
      settings,
      `${items.length} draft${items.length === 1 ? '' : 's'} waiting for your OK`,
      'Drafts waiting for your OK',
      `<p>I've written these. Nothing goes out until you approve it in the dashboard – check every fact and price first.</p><ul style="padding-left:20px">${items.map((i) => `<li style="margin:0 0 6px">${escapeHtml(i)}</li>`).join('')}</ul>`,
      items.map((i) => `- ${i}`).join('\n'),
      { label: 'Review and approve', url: DASH() },
    );
    if (status === 'sent') await logBot('approval_request', `Asked for approval of ${items.length} draft${items.length === 1 ? '' : 's'}`);
  }
  const day = await postingDay(settings, today);
  let report = false;
  const isMonday = new Date(`${today}T00:00:00Z`).getUTCDay() === 1;
  if (settings.monday_report && isMonday && !(await alreadyDone(`report:${today}`))) report = await sendWeeklyReport(settings, now, `report:${today}`);
  const alerts = await sendAlerts(settings, today);
  const result: BotRunResult = { enabled: settings.enabled, drafted_posts: posts.length, drafted_email: Boolean(campaign), published: day.published, packed: day.packed, report, alerts };
  await logBot('run', `Daily run: ${posts.length} caption${posts.length === 1 ? '' : 's'}${campaign ? ', 1 news email' : ''} drafted; ${day.published} published; ${day.packed} in the posting pack; ${alerts} alert${alerts === 1 ? '' : 's'}${report ? '; weekly report sent' : ''}.`, { ...result });
  return result;
}

/** The weekly report (Mondays, or the "Send me the report now" button). */
export async function sendWeeklyReport(settings: BotSettings, now = new Date(), dedupeKey?: string): Promise<boolean> {
  const r = await buildWeeklyReport(now);
  const status = await emailJohnny(settings, `Weekly marketing report – ${r.weekLabel}`, `Your week in marketing (${r.weekLabel})`, r.html, r.text, { label: 'Open Marketing results', url: `${env.siteUrl}/admin/marketing` });
  if (status !== 'sent') return false;
  await logBot('report', `Sent the weekly report for ${r.weekLabel}`, {}, dedupeKey);
  return true;
}
