'use client';

import { useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { api, ApiError, fmtDate, fmtMoney, getParam, setParam, useApi } from '../api';
import { Badge, Button, DataTable, Drawer, Empty, ErrorNote, Loading, Notice, PageHeader, Panel, StatCard, cx, useToast, type Column } from '../ui';

// ------------------------------------------------------------------ types
interface Link { id: string; slug: string; name: string; channel: string; campaign: string | null; destination: string; clicks: number; last_clicked_at: string | null; active: boolean; created_at: string }
interface Code { id: string; code: string; description: string; discount_type: 'percent' | 'amount'; discount_value: number; service_slugs: string[]; starts_on: string | null; ends_on: string | null; max_uses: number | null; uses: number; first_visit_only: boolean; campaign: string | null; active: boolean; show_on_site?: boolean; created_at: string }
interface Campaign { id: string; name: string; subject: string; preheader: string | null; heading: string; body: string; cta_label: string | null; cta_url: string | null; status: 'draft' | 'sending' | 'sent'; recipients: number; sent_count: number; failed_count: number; test_sent_at: string | null; started_at: string | null; sent_at: string | null; created_at: string; created_by?: string | null; approval_requested_at?: string | null }
interface Post { id: string; post_date: string; channel: string; format: string; title: string; caption: string; hashtags: string; status: 'idea' | 'draft' | 'ready' | 'posted'; media_url: string | null; link_id: string | null; posted_url: string | null; notes: string | null; media_path?: string | null; bot_drafted_at?: string | null; approved_at?: string | null; published_at?: string | null; publish_error?: string | null; pack_sent_at?: string | null }
interface Visit { appointment_id: string; ends_at: string; service_name: string; customer_name: string; request: { status: string; sent_at: string | null; error: string | null } | null; blocker: string | null }
interface ReviewSettings { enabled: boolean; google_review_url: string; cooldown_days: number }
interface Data {
  ready: boolean;
  site_url: string;
  email_configured: boolean;
  ai_configured: boolean;
  daily_cap: number;
  channels: { key: string; label: string }[];
  services: { slug: string; name: string; price_cents: number }[];
  links: Link[];
  codes: Code[];
  campaigns: Campaign[];
  posts: Post[];
  subscribers: number;
  reviews: { settings: ReviewSettings | null; visits: Visit[] };
}
type Ctx = { d: Data; reload: () => Promise<void>; toast: (t: string, tone?: 'ok' | 'err') => void; open: (tab: 'social' | 'email', id: string) => void };

const TABS = [
  ['results', 'Results'],
  ['bot', 'Campaign bot'],
  ['links', 'Links & codes'],
  ['email', 'News emails'],
  ['social', 'Social planner'],
  ['reviews', 'Google reviews'],
] as const;
type Tab = (typeof TABS)[number][0];

const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));
const money = (c: number) => `$${c % 100 ? (c / 100).toFixed(2) : c / 100}`;
const todayYmd = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Australia/Melbourne' }).format(new Date());

function Field({ label, hint, error, children, className = '' }: { label: string; hint?: ReactNode; error?: string; children: ReactNode; className?: string }) {
  return (
    <label className={cx('block', className)}>
      <span className="field-label">{label}</span>
      {children}
      {error ? <span className="mt-1 block text-xs font-medium text-danger">{error}</span> : hint ? <span className="mt-1 block text-xs text-muted">{hint}</span> : null}
    </label>
  );
}

function CopyButton({ text, label = 'Copy', toast }: { text: string; label?: string; toast: Ctx['toast'] }) {
  return (
    <Button
      size="sm"
      variant="secondary"
      onClick={async (e) => {
        e.stopPropagation();
        try {
          await navigator.clipboard.writeText(text);
          toast('Copied');
        } catch {
          toast('Couldn’t copy – select and copy it instead', 'err');
        }
      }}
    >
      {label}
    </Button>
  );
}

/** Dashboard → Marketing: in-house marketing for the clinic. */
export function MarketingSection() {
  const data = useApi<Data>('/api/admin/marketing');
  const [tab, setTabState] = useState<Tab>(() => (TABS.find(([k]) => k === getParam('tab'))?.[0] ?? 'results'));
  const { toast, toastNode } = useToast();
  const [focus, setFocus] = useState<string | null>(null);
  const setTab = (t: Tab) => {
    setTabState(t);
    setParam('tab', t === 'results' ? null : t);
  };

  if (data.loading && !data.data) return <Loading />;
  if (data.error) return <ErrorNote message={data.error} />;
  const d = data.data!;
  const ctx: Ctx = {
    d,
    reload: data.reload,
    toast,
    open: (t, id) => {
      setFocus(id);
      setTab(t);
    },
  };

  return (
    <div className="space-y-6">
      {toastNode}
      <PageHeader
        title="Marketing"
        description="Tracked links and offer codes, news emails to people who opted in, your social media plan and Google review requests – with results by channel."
      />
      {!d.ready && (
        <Notice tone="warn">
          The marketing tables aren&apos;t in the database yet. Run <code>supabase/migrations/20261214000019_marketing.sql</code> in the Supabase SQL Editor, then reload this page.
        </Notice>
      )}
      <div className="flex flex-wrap gap-1 border-b border-line" role="tablist" aria-label="Marketing">
        {TABS.map(([k, l]) => (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={tab === k}
            onClick={() => setTab(k)}
            className={cx('-mb-px border-b-2 px-4 py-2.5 text-sm font-medium transition', tab === k ? 'border-royal text-royal' : 'border-transparent text-muted hover:text-charcoal')}
          >
            {l}
          </button>
        ))}
      </div>
      {d.ready && tab === 'results' && <ResultsTab ctx={ctx} />}
      {d.ready && tab === 'bot' && <BotTab ctx={ctx} />}
      {d.ready && tab === 'links' && <LinksTab ctx={ctx} />}
      {d.ready && tab === 'email' && <EmailTab ctx={ctx} initialOpen={focus} />}
      {d.ready && tab === 'social' && <SocialTab ctx={ctx} initialOpen={focus} />}
      {d.ready && tab === 'reviews' && <ReviewsTab ctx={ctx} />}
    </div>
  );
}

// ------------------------------------------------------------------ results
interface Results {
  days: number;
  totals: { enquiries: number; online_bookings: number; first_sessions: number; booked_value_cents: number; link_clicks: number; reviews_requested: number; emails_sent: number; new_optins: number; subscribers: number };
  targets: { reviews: number; enquiries_and_bookings: number; first_sessions: number; email_optins: number };
  channels: { channel: string; enquiries: number; bookings: number; booked_value_cents: number }[];
  campaigns: { campaign: string; enquiries: number; bookings: number }[];
  codes: { code: string; uses: number }[];
  links: { slug: string; name: string; channel: string; clicks: number; last_clicked_at: string | null }[];
}

function ResultsTab({ ctx }: { ctx: Ctx }) {
  const [days, setDays] = useState(42);
  const r = useApi<Results>(`/api/admin/marketing/results?days=${days}`);
  const res = r.data;
  const channelLabel = (key: string) => ctx.d.channels.find((c) => c.key === key)?.label ?? key;
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted">Enquiries and online bookings, by where the person came from. Targets are from the six-week Bundoora launch plan.</p>
        <select className="field !w-auto !py-2 !text-sm" value={days} onChange={(e) => setDays(Number(e.target.value))} aria-label="Period">
          <option value={7}>Last 7 days</option>
          <option value={14}>Last 14 days</option>
          <option value={30}>Last 30 days</option>
          <option value={42}>Last 6 weeks</option>
          <option value={90}>Last 90 days</option>
          <option value={365}>Last 12 months</option>
        </select>
      </div>
      {r.error && <ErrorNote message={r.error} />}
      {!res ? (
        <Loading />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard label="Enquiries + online bookings" value={res.totals.enquiries + res.totals.online_bookings} hint={`Launch target ${res.targets.enquiries_and_bookings}`} />
            <StatCard label="First sessions booked online" value={res.totals.first_sessions} hint={`Launch target ${res.targets.first_sessions} · ${fmtMoney(res.totals.booked_value_cents)} booked`} />
            <StatCard label="Review requests sent" value={res.totals.reviews_requested} hint={`Target ${res.targets.reviews} new Google reviews`} />
            <StatCard label="New news opt-ins" value={res.totals.new_optins} hint={`${res.totals.subscribers} subscribed · target ${res.targets.email_optins}`} />
          </div>
          <Panel title="By channel" pad={false}>
            {res.channels.length ? (
              <table className="w-full text-sm">
                <thead className="bg-mist text-left text-xs uppercase tracking-wider text-muted">
                  <tr><th className="px-5 py-2.5">Channel</th><th className="px-5 py-2.5 text-right">Enquiries</th><th className="px-5 py-2.5 text-right">Online bookings</th><th className="px-5 py-2.5 text-right">Booked value</th></tr>
                </thead>
                <tbody>
                  {res.channels.map((c) => (
                    <tr key={c.channel} className="border-t border-line">
                      <td className="px-5 py-2.5 font-medium">{c.channel}</td>
                      <td className="px-5 py-2.5 text-right tabular-nums">{c.enquiries}</td>
                      <td className="px-5 py-2.5 text-right tabular-nums">{c.bookings}</td>
                      <td className="px-5 py-2.5 text-right tabular-nums">{fmtMoney(c.booked_value_cents)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p className="p-5 text-sm text-muted">No enquiries or online bookings in this period yet.</p>
            )}
          </Panel>
          <div className="grid gap-6 lg:grid-cols-2">
            <Panel title="Tracked link clicks (all time)" pad={false}>
              {res.links.length ? (
                <ul className="divide-y divide-line text-sm">
                  {res.links.map((l) => (
                    <li key={l.slug} className="flex items-center justify-between gap-3 px-5 py-2.5">
                      <span className="min-w-0"><span className="font-medium">{l.name}</span><span className="block text-xs text-muted">/go/{l.slug} · {channelLabel(l.channel)}</span></span>
                      <span className="shrink-0 text-right tabular-nums"><span className="font-semibold">{l.clicks}</span><span className="block text-xs text-muted">{l.last_clicked_at ? `last ${fmtDate(l.last_clicked_at)}` : 'no clicks yet'}</span></span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="p-5 text-sm text-muted">No tracked links yet – add them under Links &amp; codes.</p>
              )}
            </Panel>
            <Panel title="Campaigns and offer codes">
              <div className="space-y-4 text-sm">
                {res.campaigns.length ? (
                  <ul className="space-y-1.5">{res.campaigns.map((c) => <li key={c.campaign} className="flex justify-between"><span className="font-medium">{c.campaign}</span><span className="text-muted">{c.enquiries} enquiries · {c.bookings} bookings</span></li>)}</ul>
                ) : (
                  <p className="text-muted">No campaign-tagged enquiries yet.</p>
                )}
                {res.codes.length > 0 && <ul className="space-y-1.5 border-t border-line pt-3">{res.codes.map((c) => <li key={c.code} className="flex justify-between"><span className="font-mono">{c.code}</span><span className="text-muted">{c.uses} online bookings</span></li>)}</ul>}
                <p className="border-t border-line pt-3 text-xs text-muted">{res.totals.emails_sent} news emails sent in this period. People who walk in, phone or message on Instagram show as “Direct / not tracked” – ask “how did you hear about us?” and note it on the lead.</p>
              </div>
            </Panel>
          </div>
        </>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ links & codes
function LinksTab({ ctx }: { ctx: Ctx }) {
  const { d, reload, toast } = ctx;
  const [newLink, setNewLink] = useState(false);
  const [newCode, setNewCode] = useState(false);
  const [busy, setBusy] = useState(false);
  const channelLabel = (key: string) => d.channels.find((c) => c.key === key)?.label ?? key;
  const host = d.site_url.replace(/^https?:\/\//, '');

  const linkCols: Column<Link>[] = [
    { key: 'name', header: 'Link', render: (l) => <span><span className="font-medium">{l.name}</span><span className="block text-xs text-muted">{channelLabel(l.channel)}{l.campaign ? ` · ${l.campaign}` : ''}</span></span>, sortValue: (l) => l.name.toLowerCase() },
    { key: 'url', header: 'Share this', render: (l) => <span className="font-mono text-xs">{host}/go/{l.slug}</span> },
    { key: 'dest', header: 'Goes to', render: (l) => <span className="text-xs">{l.destination}</span> },
    { key: 'clicks', header: 'Clicks', render: (l) => l.clicks, sortValue: (l) => l.clicks },
    {
      key: 'actions',
      header: '',
      render: (l) => (
        <span className="flex justify-end gap-1.5">
          <CopyButton text={`${d.site_url}/go/${l.slug}`} toast={toast} />
          <Button
            size="sm"
            variant="ghost"
            onClick={async (e) => {
              e.stopPropagation();
              try {
                await api(`/api/admin/marketing/links/${l.id}`, { method: 'PATCH', body: { active: !l.active } });
                await reload();
              } catch (err) {
                toast(errText(err), 'err');
              }
            }}
          >
            {l.active ? 'Switch off' : 'Switch on'}
          </Button>
        </span>
      ),
    },
  ];

  const codeCols: Column<Code>[] = [
    { key: 'code', header: 'Code', render: (c) => <span><span className="font-mono font-semibold">{c.code}</span>{!c.active && <Badge className="ml-2">Off</Badge>}{c.active && c.show_on_site && <Badge tone="green" className="ml-2">On website</Badge>}<span className="block text-xs text-muted">{c.description}</span></span>, sortValue: (c) => c.code },
    { key: 'offer', header: 'Offer', render: (c) => <span>{c.discount_type === 'percent' ? `${c.discount_value}% off` : `${money(c.discount_value)} off`}<span className="block text-xs text-muted">{c.service_slugs.length ? c.service_slugs.map((s) => d.services.find((x) => x.slug === s)?.name ?? s).join(', ') : 'Any priced service'}{c.first_visit_only ? ' · first visits only' : ''}</span></span> },
    { key: 'dates', header: 'Valid', render: (c) => <span className="text-xs">{c.starts_on ?? 'now'} → {c.ends_on ?? 'no end date'}</span> },
    { key: 'uses', header: 'Used', render: (c) => `${c.uses}${c.max_uses ? ` / ${c.max_uses}` : ''}`, sortValue: (c) => c.uses },
    {
      key: 'actions',
      header: '',
      render: (c) => (
        <span className="flex justify-end gap-1.5">
          <CopyButton text={`${d.site_url}/book?code=${c.code}`} label="Copy booking link" toast={toast} />
          <Button
            size="sm"
            variant="ghost"
            onClick={async () => {
              try {
                await api(`/api/admin/marketing/codes/${c.id}`, { method: 'PATCH', body: { show_on_site: !c.show_on_site } });
                await reload();
              } catch (err) {
                toast(errText(err), 'err');
              }
            }}
          >
            {c.show_on_site ? 'Hide from website' : 'Show on website'}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={async () => {
              try {
                await api(`/api/admin/marketing/codes/${c.id}`, { method: 'PATCH', body: { active: !c.active } });
                await reload();
              } catch (err) {
                toast(errText(err), 'err');
              }
            }}
          >
            {c.active ? 'Switch off' : 'Switch on'}
          </Button>
        </span>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <Panel
        title="Tracked links"
        actions={
          <span className="flex gap-2">
            {d.links.length === 0 && (
              <Button
                variant="secondary"
                size="sm"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    const r = await api<{ links: Link[] }>('/api/admin/marketing/links', { body: { starter: true } });
                    toast(`${r.links.length} launch links added`);
                    await reload();
                  } catch (e) {
                    toast(errText(e), 'err');
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                Add launch links
              </Button>
            )}
            <Button size="sm" onClick={() => setNewLink(true)}>New link</Button>
          </span>
        }
        pad={false}
      >
        <p className="border-b border-line px-5 py-3 text-xs text-muted">
          Use a different link in each place – Google profile buttons, Instagram bio, ads, flyers – and Results shows which one brings people in. For a flyer QR code, paste the link into Canva&apos;s free QR code tool. Links can be switched off but not renamed, as they may already be printed.
        </p>
        <DataTable rows={d.links} columns={linkCols} empty={<Empty title="No tracked links yet">Add the launch links to start with the ones in your campaign plan.</Empty>} />
      </Panel>

      <Panel title="Offer codes" actions={<Button size="sm" onClick={() => setNewCode(true)}>New code</Button>} pad={false}>
        <p className="border-b border-line px-5 py-3 text-xs text-muted">
          People enter codes on the booking page and the discounted price is saved on the booking. Australian Consumer Law: only advertise a “usual price” you genuinely charge, and state any conditions (end date, first visit only) wherever you promote the code.
        </p>
        <DataTable rows={d.codes} columns={codeCols} empty={<Empty title="No offer codes yet">Make one when you have chosen your launch offer – for example BUNDOORA20 for $20 off a first massage.</Empty>} />
      </Panel>

      <LinkDrawer open={newLink} onClose={() => setNewLink(false)} ctx={ctx} />
      <CodeDrawer open={newCode} onClose={() => setNewCode(false)} ctx={ctx} />
    </div>
  );
}

function useForm() {
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  async function run(fn: () => Promise<void>, toast: Ctx['toast']): Promise<boolean> {
    setBusy(true);
    setErrors({});
    try {
      await fn();
      return true;
    } catch (e) {
      if (e instanceof ApiError && e.fields) setErrors(e.fields);
      toast(errText(e), 'err');
      return false;
    } finally {
      setBusy(false);
    }
  }
  return { errors, busy, run };
}

const DESTINATIONS: [string, string][] = [
  ['/', 'Home page'],
  ['/book', 'Book online'],
  ['/sports-performance#special', '6-Week High-Performance Program'],
  ['/sports-performance', 'Sports performance'],
  ['/recovery-remedial-massage', 'Remedial massage'],
  ['/performance-testing', 'Performance testing'],
  ['/performance-academy', 'Football Performance Academy'],
  ['/club-performance-services', 'Club services'],
  ['/clinic', 'The clinic'],
  ['/contact', 'Contact'],
];

function LinkDrawer({ open, onClose, ctx }: { open: boolean; onClose: () => void; ctx: Ctx }) {
  const f = useForm();
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    await f.run(async () => {
      await api('/api/admin/marketing/links', { body: { slug: fd.get('slug'), name: fd.get('name'), channel: fd.get('channel'), campaign: fd.get('campaign') || null, destination: fd.get('destination') } });
      ctx.toast('Link added');
      await ctx.reload();
      onClose();
    }, ctx.toast);
  }
  return (
    <Drawer open={open} onClose={onClose} title="New tracked link">
      <form onSubmit={submit} className="space-y-4 rounded-xl border border-line bg-white p-5">
        <Field label="Name" hint="For you – e.g. “Bundoora Bulls flyer”" error={f.errors.name}><input name="name" required className="field" maxLength={120} /></Field>
        <Field label="Link" hint={`${ctx.d.site_url.replace(/^https?:\/\//, '')}/go/… – short, lower-case, e.g. bulls-flyer`} error={f.errors.slug}><input name="slug" required className="field" pattern="[a-z0-9-]{2,40}" maxLength={40} /></Field>
        <Field label="Where it's shared" error={f.errors.channel}>
          <select name="channel" className="field" defaultValue="flyer_qr">{ctx.d.channels.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}</select>
        </Field>
        <Field label="Page it opens" error={f.errors.destination}>
          <select name="destination" className="field" defaultValue="/book">{DESTINATIONS.map(([v, l]) => <option key={v} value={v}>{l} ({v})</option>)}</select>
        </Field>
        <Field label="Campaign (optional)" hint="Groups links in Results, e.g. bundoora-launch" error={f.errors.campaign}><input name="campaign" className="field" defaultValue="bundoora-launch" maxLength={80} /></Field>
        <div className="flex justify-end gap-2"><Button variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" disabled={f.busy}>{f.busy ? 'Saving…' : 'Add link'}</Button></div>
      </form>
    </Drawer>
  );
}

function CodeDrawer({ open, onClose, ctx }: { open: boolean; onClose: () => void; ctx: Ctx }) {
  const f = useForm();
  const [type, setType] = useState<'amount' | 'percent'>('amount');
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const raw = Number(fd.get('value'));
    await f.run(async () => {
      await api('/api/admin/marketing/codes', {
        body: {
          code: fd.get('code'),
          description: fd.get('description'),
          discount_type: type,
          discount_value: type === 'amount' ? Math.round(raw * 100) : Math.round(raw),
          service_slugs: fd.getAll('services'),
          starts_on: fd.get('starts_on') || null,
          ends_on: fd.get('ends_on') || null,
          max_uses: fd.get('max_uses') ? Number(fd.get('max_uses')) : null,
          first_visit_only: fd.get('first_visit_only') === 'on',
          show_on_site: fd.get('show_on_site') === 'on',
          campaign: fd.get('campaign') || null,
        },
      });
      ctx.toast('Code added');
      await ctx.reload();
      onClose();
    }, ctx.toast);
  }
  return (
    <Drawer open={open} onClose={onClose} title="New offer code">
      <form onSubmit={submit} className="space-y-4 rounded-xl border border-line bg-white p-5">
        <Field label="Code" hint="What people type, e.g. BUNDOORA20" error={f.errors.code}><input name="code" required className="field uppercase" maxLength={24} /></Field>
        <Field label="Description" hint="Shown to staff on the booking, e.g. Bundoora launch – first massage" error={f.errors.description}><input name="description" required className="field" maxLength={200} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Discount type">
            <select className="field" value={type} onChange={(e) => setType(e.target.value as 'amount' | 'percent')}><option value="amount">Dollars off</option><option value="percent">Percent off</option></select>
          </Field>
          <Field label={type === 'amount' ? 'Dollars off' : 'Percent off'} error={f.errors.discount_value}><input name="value" type="number" min={1} max={type === 'percent' ? 100 : 2000} step={type === 'amount' ? '0.01' : '1'} required className="field" /></Field>
        </div>
        <fieldset>
          <legend className="field-label">Applies to (none ticked = any service with a price)</legend>
          <div className="grid max-h-48 gap-1.5 overflow-y-auto rounded-md border border-line p-3 text-sm">
            {ctx.d.services.map((s) => <label key={s.slug} className="flex items-center gap-2"><input type="checkbox" name="services" value={s.slug} className="accent-royal" />{s.name} <span className="text-muted">({money(s.price_cents)})</span></label>)}
          </div>
        </fieldset>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Starts (optional)" error={f.errors.starts_on}><input name="starts_on" type="date" className="field" /></Field>
          <Field label="Ends (optional)" error={f.errors.ends_on}><input name="ends_on" type="date" className="field" /></Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Use limit (optional)" error={f.errors.max_uses}><input name="max_uses" type="number" min={1} className="field" /></Field>
          <Field label="Campaign (optional)"><input name="campaign" className="field" defaultValue="bundoora-launch" maxLength={80} /></Field>
        </div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="first_visit_only" className="accent-royal" /> First visit only (anyone with an earlier booking can’t use it)</label>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="show_on_site" className="accent-royal" /> Show on the website (booking bar, home page and phone “Book now” bar)</label>
        <div className="flex justify-end gap-2"><Button variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" disabled={f.busy}>{f.busy ? 'Saving…' : 'Add code'}</Button></div>
      </form>
    </Drawer>
  );
}

// ------------------------------------------------------------------ email
const STATUS_TONE = { draft: 'neutral', sending: 'amber', sent: 'green' } as const;

function EmailTab({ ctx, initialOpen }: { ctx: Ctx; initialOpen?: string | null }) {
  const { d } = ctx;
  const [openId, setOpenId] = useState<string | 'new' | null>(() => (initialOpen && d.campaigns.some((c) => c.id === initialOpen) ? initialOpen : null));
  const open = openId && openId !== 'new' ? d.campaigns.find((c) => c.id === openId) ?? null : null;
  const cols: Column<Campaign>[] = [
    { key: 'name', header: 'Campaign', render: (c) => <span><span className="font-medium">{c.name}</span><span className="block text-xs text-muted">{c.subject}</span></span>, sortValue: (c) => c.name.toLowerCase() },
    { key: 'status', header: 'Status', render: (c) => <Badge tone={STATUS_TONE[c.status]}>{c.status === 'sending' ? `Sending (${c.sent_count}/${c.recipients})` : c.status === 'sent' ? 'Sent' : 'Draft'}</Badge> },
    { key: 'sent', header: 'Sent to', render: (c) => (c.status === 'draft' ? '–' : `${c.sent_count}${c.failed_count ? ` (${c.failed_count} failed)` : ''}`) },
    { key: 'date', header: 'Date', render: (c) => fmtDate(c.sent_at ?? c.started_at ?? c.created_at), sortValue: (c) => c.sent_at ?? c.created_at },
  ];
  return (
    <div className="space-y-6">
      {!d.email_configured && <Notice tone="warn">Email isn&apos;t set up on the server (RESEND_API_KEY / RESEND_FROM), so news emails can&apos;t be sent yet.</Notice>}
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Subscribed to ASPARC news" value={d.subscribers} hint="Ticked “send me ASPARC news” and haven’t unsubscribed" />
        <StatCard label="Campaigns sent" value={d.campaigns.filter((c) => c.status === 'sent').length} />
        <StatCard label="Daily sending limit" value={d.daily_cap} hint="Larger lists send over several days automatically" tone="muted" />
      </div>
      <Panel title="News emails" actions={<Button size="sm" onClick={() => setOpenId('new')}>New email</Button>} pad={false}>
        <p className="border-b border-line px-5 py-3 text-xs text-muted">
          Only goes to people who opted in to news (never to people who only made an enquiry). Every email names ASPARC with the clinic address and has an unsubscribe link that works straight away – as the Spam Act requires.
        </p>
        <DataTable rows={d.campaigns} columns={cols} onRowClick={(c) => setOpenId(c.id)} empty={<Empty title="No news emails yet">Write your first one – for example announcing the Bundoora clinic.</Empty>} />
      </Panel>
      {openId && <CampaignDrawer key={openId} campaign={open} onClose={() => setOpenId(null)} ctx={ctx} onCreated={(id) => setOpenId(id)} />}
    </div>
  );
}

function CampaignDrawer({ campaign, onClose, ctx, onCreated }: { campaign: Campaign | null; onClose: () => void; ctx: Ctx; onCreated: (id: string) => void }) {
  const editable = !campaign || campaign.status === 'draft';
  const [v, setV] = useState({
    name: campaign?.name ?? 'Bundoora clinic now open',
    subject: campaign?.subject ?? '',
    preheader: campaign?.preheader ?? '',
    heading: campaign?.heading ?? '',
    body: campaign?.body ?? 'Hi {first_name},\n\n',
    cta_label: campaign?.cta_label ?? 'Book online',
    cta_url: campaign?.cta_url ?? '/go/news',
  });
  const [brief, setBrief] = useState('');
  const [preview, setPreview] = useState<{ html: string; recipients: number } | null>(null);
  const checked = Boolean(preview || campaign?.test_sent_at);
  const [busy, setBusy] = useState<string | null>(null);
  const f = useForm();
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setV({ ...v, [k]: e.target.value });

  async function save(): Promise<string | null> {
    let id: string | null = campaign?.id ?? null;
    const ok = await f.run(async () => {
      const body = { ...v, preheader: v.preheader || null, cta_label: v.cta_label || null, cta_url: v.cta_url || null };
      if (campaign) await api(`/api/admin/marketing/campaigns/${campaign.id}`, { method: 'PATCH', body });
      else id = (await api<{ campaign: Campaign }>('/api/admin/marketing/campaigns', { body })).campaign.id;
      await ctx.reload();
    }, ctx.toast);
    return ok ? id : null;
  }
  async function act(action: string, extra: Record<string, unknown> = {}) {
    setBusy(action);
    try {
      const id = editable ? await save() : campaign!.id;
      if (!id) return;
      if (!campaign && id) onCreated(id);
      const r = await api<Record<string, unknown>>(`/api/admin/marketing/campaigns/${id}/action`, { body: { action, ...extra } });
      if (action === 'preview') setPreview(r as unknown as { html: string; recipients: number });
      if (action === 'test') ctx.toast('Test sent to your email');
      if (action === 'send' || action === 'continue' || action === 'retry') {
        const remaining = Number(r.remaining ?? 0);
        ctx.toast(remaining ? `Sent ${r.sent}. ${remaining} more will go out tomorrow (daily limit).` : `Sent ${r.sent}.`);
      }
      if (action === 'duplicate') {
        ctx.toast('Copy made');
        onCreated((r.campaign as Campaign).id);
      }
      await ctx.reload();
    } catch (e) {
      ctx.toast(errText(e), 'err');
    } finally {
      setBusy(null);
    }
  }
  async function draft() {
    setBusy('ai');
    try {
      const r = await api<{ subject: string; preheader: string; heading: string; body: string; cta_label: string }>('/api/admin/marketing/ai', { body: { kind: 'email', brief } });
      setV({ ...v, subject: r.subject, preheader: r.preheader, heading: r.heading, body: r.body, cta_label: r.cta_label || v.cta_label });
      ctx.toast('Draft written – check every fact and price before sending');
    } catch (e) {
      ctx.toast(errText(e), 'err');
    } finally {
      setBusy(null);
    }
  }

  return (
    <Drawer open onClose={onClose} title={campaign ? campaign.name : 'New news email'} wide>
      <div className="space-y-5">
        {campaign?.created_by === 'campaign bot' && campaign.status === 'draft' && (
          <Notice>Drafted by the campaign bot from your services, prices and offer codes. Check every fact and price, edit anything you like, preview it, then send – nothing goes out until you do.</Notice>
        )}
        {campaign && campaign.status !== 'draft' && (
          <Notice>
            {campaign.status === 'sending' ? `Sending: ${campaign.sent_count} of ${campaign.recipients} sent so far. The rest go out automatically each morning.` : `Sent to ${campaign.sent_count} people on ${fmtDate(campaign.sent_at)}.`}
            {campaign.failed_count > 0 && ` ${campaign.failed_count} failed.`}
          </Notice>
        )}
        {editable && ctx.d.ai_configured && (
          <div className="rounded-xl border border-line bg-white p-4">
            <Field label="Draft it with AI (optional)" hint="Say what it's about. The AI only uses your live services and prices; check everything before sending.">
              <textarea className="field" rows={2} value={brief} onChange={(e) => setBrief(e.target.value)} placeholder="e.g. Announce we're open at Bundoora, mention the 6-week program offer and remedial massage, invite them to book" maxLength={1500} />
            </Field>
            <div className="mt-2 flex justify-end"><Button size="sm" variant="secondary" disabled={brief.trim().length < 5 || busy !== null} onClick={draft}>{busy === 'ai' ? 'Writing…' : 'Write draft'}</Button></div>
          </div>
        )}
        <fieldset disabled={!editable} className="space-y-4 rounded-xl border border-line bg-white p-5">
          <Field label="Campaign name (for you)" error={f.errors.name}><input className="field" value={v.name} onChange={set('name')} maxLength={120} /></Field>
          <Field label="Subject line" error={f.errors.subject}><input className="field" value={v.subject} onChange={set('subject')} maxLength={150} /></Field>
          <Field label="Preview text (optional)" hint="The grey line shown after the subject in most inboxes" error={f.errors.preheader}><input className="field" value={v.preheader} onChange={set('preheader')} maxLength={200} /></Field>
          <Field label="Heading" error={f.errors.heading}><input className="field" value={v.heading} onChange={set('heading')} maxLength={150} /></Field>
          <Field label="Email text" hint="Blank line = new paragraph · lines starting “- ” = bullet points · **bold** · [link text](/book) · {first_name} = their first name" error={f.errors.body}>
            <textarea className="field font-mono text-sm" rows={12} value={v.body} onChange={set('body')} maxLength={8000} />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Button text (optional)" error={f.errors.cta_label}><input className="field" value={v.cta_label} onChange={set('cta_label')} maxLength={60} /></Field>
            <Field label="Button link" hint="A tracked link like /go/news counts clicks from this email" error={f.errors.cta_url}><input className="field" value={v.cta_url} onChange={set('cta_url')} maxLength={500} /></Field>
          </div>
        </fieldset>
        <div className="flex flex-wrap justify-end gap-2">
          {campaign && campaign.status !== 'draft' && <Button variant="secondary" disabled={busy !== null} onClick={() => act('duplicate')}>Duplicate</Button>}
          {campaign?.status === 'sending' && <Button variant="secondary" disabled={busy !== null} onClick={() => act('continue')}>{busy === 'continue' ? 'Sending…' : 'Send more now'}</Button>}
          {campaign && campaign.failed_count > 0 && <Button variant="secondary" disabled={busy !== null} onClick={() => act('retry')}>Retry failed</Button>}
          {editable && campaign && (
            <Button
              variant="danger"
              disabled={busy !== null}
              onClick={async () => {
                if (!window.confirm('Delete this draft?')) return;
                try {
                  await api(`/api/admin/marketing/campaigns/${campaign.id}`, { method: 'DELETE' });
                  await ctx.reload();
                  onClose();
                } catch (e) {
                  ctx.toast(errText(e), 'err');
                }
              }}
            >
              Delete draft
            </Button>
          )}
          {editable && <Button variant="secondary" disabled={busy !== null || f.busy} onClick={async () => { if (await save()) ctx.toast('Saved'); }}>Save draft</Button>}
          <Button variant="secondary" disabled={busy !== null} onClick={() => act('preview')}>{busy === 'preview' ? 'Loading…' : 'Preview'}</Button>
          {editable && <Button variant="secondary" disabled={busy !== null || !ctx.d.email_configured} onClick={() => act('test')}>{busy === 'test' ? 'Sending…' : 'Send me a test'}</Button>}
          {editable && (
            <Button
              disabled={busy !== null || !ctx.d.email_configured || ctx.d.subscribers === 0 || !campaign || !checked}
              title={!checked ? 'Preview it or send yourself a test first' : undefined}
              onClick={() => {
                const n = ctx.d.subscribers;
                if (window.confirm(`Send “${v.subject}” to ${n} ${n === 1 ? 'person' : 'people'}? This can't be undone.`)) void act('send', { confirm_count: n });
              }}
            >
              {busy === 'send' ? 'Sending…' : `Send to ${ctx.d.subscribers}`}
            </Button>
          )}
        </div>
        {editable && !checked && <p className="text-right text-xs text-muted">Preview it (or send yourself a test) before sending to everyone. Save it first if it&apos;s new.</p>}
        {preview && (
          <Panel title={`Preview – as ${preview.recipients} subscriber${preview.recipients === 1 ? '' : 's'} will see it (with their own name)`} pad={false}>
            <iframe title="Email preview" srcDoc={preview.html} sandbox="" className="h-[640px] w-full rounded-b-xl bg-white" />
          </Panel>
        )}
      </div>
    </Drawer>
  );
}

// ------------------------------------------------------------------ social
const CHANNEL_LABEL: Record<string, string> = { instagram: 'Instagram', facebook: 'Facebook', google: 'Google profile', tiktok: 'TikTok', other: 'Other' };
const POST_TONE = { idea: 'neutral', draft: 'sky', ready: 'blue', posted: 'green' } as const;

function SocialTab({ ctx, initialOpen }: { ctx: Ctx; initialOpen?: string | null }) {
  const { d, toast, reload } = ctx;
  const focused = initialOpen ? d.posts.find((p) => p.id === initialOpen) : undefined;
  const [month, setMonth] = useState(() => (focused?.post_date ?? todayYmd()).slice(0, 7));
  const [openId, setOpenId] = useState<string | null>(focused?.id ?? null);
  const [newDate, setNewDate] = useState<string | null>(null);
  const [starterFrom, setStarterFrom] = useState(todayYmd());
  const [busy, setBusy] = useState(false);
  const open = openId ? d.posts.find((p) => p.id === openId) ?? null : null;

  const grid = useMemo(() => {
    const [y, m] = month.split('-').map(Number);
    const first = new Date(Date.UTC(y, m - 1, 1));
    const offset = (first.getUTCDay() + 6) % 7; // Monday first
    const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const cells: (string | null)[] = Array.from({ length: offset }, () => null);
    for (let i = 1; i <= days; i++) cells.push(`${month}-${String(i).padStart(2, '0')}`);
    while (cells.length % 7) cells.push(null);
    return cells;
  }, [month]);
  const shift = (n: number) => {
    const [y, m] = month.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1 + n, 1));
    setMonth(dt.toISOString().slice(0, 7));
  };
  const today = todayYmd();
  const upcoming = d.posts.filter((p) => p.post_date >= today && p.status !== 'posted').slice(0, 8);

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-4">
        <StatCard label="Ideas" value={d.posts.filter((p) => p.status === 'idea').length} />
        <StatCard label="Drafts" value={d.posts.filter((p) => p.status === 'draft').length} />
        <StatCard label="Ready to post" value={d.posts.filter((p) => p.status === 'ready').length} />
        <StatCard label="Posted" value={d.posts.filter((p) => p.status === 'posted').length} />
      </div>
      {d.posts.length === 0 && (
        <Panel title="Start with the six-week launch plan">
          <div className="flex flex-wrap items-end gap-3 text-sm">
            <p className="max-w-xl text-muted">Adds 14 post ideas (2–3 a week) from the Bundoora launch plan – clinic walk-through, meet John, the 6-week program, service spotlights, Google profile posts. You film and write each one; AI can help with captions.</p>
            <label className="text-sm"><span className="field-label">Week 1 starts</span><input type="date" className="field !w-auto" value={starterFrom} onChange={(e) => setStarterFrom(e.target.value)} /></label>
            <Button
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  await api('/api/admin/marketing/posts', { body: { starter_from: starterFrom } });
                  toast('Launch ideas added');
                  setMonth(starterFrom.slice(0, 7));
                  await reload();
                } catch (e) {
                  toast(errText(e), 'err');
                } finally {
                  setBusy(false);
                }
              }}
            >
              Add launch ideas
            </Button>
          </div>
        </Panel>
      )}
      <div className="grid gap-6 xl:grid-cols-[1fr_320px]">
        <Panel
          title={new Intl.DateTimeFormat('en-AU', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${month}-01T00:00:00Z`))}
          actions={
            <span className="flex gap-1.5">
              <Button size="sm" variant="secondary" onClick={() => shift(-1)} aria-label="Previous month">‹</Button>
              <Button size="sm" variant="secondary" onClick={() => setMonth(today.slice(0, 7))}>Today</Button>
              <Button size="sm" variant="secondary" onClick={() => shift(1)} aria-label="Next month">›</Button>
              <Button size="sm" onClick={() => setNewDate(today)}>New post</Button>
            </span>
          }
          pad={false}
        >
          <div className="grid grid-cols-7 border-b border-line bg-mist text-center text-[11px] font-semibold uppercase tracking-wider text-muted">
            {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((x) => <div key={x} className="py-2">{x}</div>)}
          </div>
          <div className="grid grid-cols-7">
            {grid.map((day, i) => (
              <div key={i} className={cx('min-h-[96px] border-b border-r border-line p-1.5 text-xs', !day && 'bg-mist/50', day === today && 'bg-sky-100/40')}>
                {day && (
                  <>
                    <button type="button" className="mb-1 w-full text-left font-semibold text-muted hover:text-royal" onClick={() => setNewDate(day)} aria-label={`New post on ${day}`}>{Number(day.slice(8))}</button>
                    <div className="space-y-1">
                      {d.posts.filter((p) => p.post_date === day).map((p) => (
                        <button key={p.id} type="button" onClick={() => setOpenId(p.id)} className={cx('block w-full truncate rounded px-1.5 py-1 text-left text-[11px] font-medium', p.status === 'posted' ? 'bg-[#e9f7ef] text-success' : p.status === 'ready' ? 'bg-royal text-white' : 'bg-mist text-charcoal hover:bg-sky-100')} title={p.title}>
                          {CHANNEL_LABEL[p.channel]?.slice(0, 2)} · {p.title}
                        </button>
                      ))}
                    </div>
                  </>
                )}
              </div>
            ))}
          </div>
        </Panel>
        <Panel title="Coming up" pad={false}>
          {upcoming.length ? (
            <ul className="divide-y divide-line text-sm">
              {upcoming.map((p) => (
                <li key={p.id}>
                  <button type="button" className="w-full px-4 py-2.5 text-left hover:bg-mist" onClick={() => setOpenId(p.id)}>
                    <span className="flex items-center justify-between gap-2"><span className="text-xs text-muted">{fmtDate(`${p.post_date}T00:00:00+11:00`, false)} · {CHANNEL_LABEL[p.channel]}</span><Badge tone={POST_TONE[p.status]}>{p.status}</Badge></span>
                    <span className="mt-0.5 block font-medium">{p.title}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="p-4 text-sm text-muted">Nothing planned. Click a day to add a post.</p>
          )}
        </Panel>
      </div>
      {(open || newDate) && <PostDrawer key={open?.id ?? newDate} post={open} date={newDate ?? today} ctx={ctx} onClose={() => { setOpenId(null); setNewDate(null); }} />}
    </div>
  );
}

function PostDrawer({ post, date, ctx, onClose }: { post: Post | null; date: string; ctx: Ctx; onClose: () => void }) {
  const [v, setV] = useState({
    post_date: post?.post_date ?? date,
    channel: post?.channel ?? 'instagram',
    format: post?.format ?? 'reel',
    title: post?.title ?? '',
    caption: post?.caption ?? '',
    hashtags: post?.hashtags ?? '',
    status: post?.status ?? 'idea',
    media_url: post?.media_url ?? '',
    link_id: post?.link_id ?? '',
    posted_url: post?.posted_url ?? '',
    notes: post?.notes ?? '',
  });
  const [busy, setBusy] = useState(false);
  const f = useForm();
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setV({ ...v, [k]: e.target.value });
  const link = ctx.d.links.find((l) => l.id === v.link_id);
  const fullText = [v.caption.trim(), link ? `${ctx.d.site_url.replace(/^https?:\/\//, '')}/go/${link.slug}` : '', v.hashtags.trim()].filter(Boolean).join('\n\n');

  const [mediaPath, setMediaPath] = useState(post?.media_path ?? null);
  const [uploading, setUploading] = useState(false);
  async function upload(file: File) {
    if (!post) return;
    setUploading(true);
    try {
      const r = await api<{ path: string; upload: { url: string; headers: Record<string, string> } }>(`/api/admin/marketing/posts/${post.id}/media`, { body: { content_type: file.type } });
      const form = new FormData();
      form.append('cacheControl', '3600');
      form.append('', file);
      const res = await fetch(r.upload.url, { method: 'PUT', headers: r.upload.headers, body: form, credentials: r.upload.url.startsWith('/') ? 'same-origin' : 'omit' });
      if (!res.ok) throw new Error(`Upload failed (${res.status})`);
      await api(`/api/admin/marketing/posts/${post.id}`, { method: 'PATCH', body: { media_path: r.path } });
      setMediaPath(r.path);
      ctx.toast('Uploaded');
      await ctx.reload();
    } catch (e) {
      ctx.toast(errText(e), 'err');
    } finally {
      setUploading(false);
    }
  }
  async function save(e?: FormEvent, overrides: Partial<typeof v> = {}) {
    e?.preventDefault();
    await f.run(async () => {
      const body = { ...v, ...overrides, media_url: v.media_url || null, link_id: v.link_id || null, posted_url: v.posted_url || null, notes: v.notes || null };
      if (post) await api(`/api/admin/marketing/posts/${post.id}`, { method: 'PATCH', body });
      else await api('/api/admin/marketing/posts', { body });
      ctx.toast('Saved');
      await ctx.reload();
      onClose();
    }, ctx.toast);
  }
  async function aiCaption() {
    setBusy(true);
    try {
      const r = await api<{ caption: string; hashtags: string }>('/api/admin/marketing/ai', { body: { kind: 'caption', brief: [v.title, v.notes].filter(Boolean).join('. '), channel: v.channel, format: v.format } });
      setV({ ...v, caption: r.caption, hashtags: r.hashtags || v.hashtags, status: v.status === 'idea' ? 'draft' : v.status });
      ctx.toast('Caption drafted – check it before posting');
    } catch (e) {
      ctx.toast(errText(e), 'err');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Drawer open onClose={onClose} title={post ? 'Post' : 'New post'} wide>
      <form onSubmit={save} className="space-y-4 rounded-xl border border-line bg-white p-5">
        <div className="grid gap-3 sm:grid-cols-4">
          <Field label="Date" error={f.errors.post_date}><input type="date" className="field" value={v.post_date} onChange={set('post_date')} required /></Field>
          <Field label="Where">
            <select className="field" value={v.channel} onChange={set('channel')}>{Object.entries(CHANNEL_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          </Field>
          <Field label="Format">
            <select className="field" value={v.format} onChange={set('format')}>{['reel', 'carousel', 'image', 'story', 'post'].map((k) => <option key={k} value={k}>{k[0].toUpperCase() + k.slice(1)}</option>)}</select>
          </Field>
          <Field label="Status">
            <select className="field" value={v.status} onChange={set('status')}>{['idea', 'draft', 'ready', 'posted'].map((k) => <option key={k} value={k}>{k[0].toUpperCase() + k.slice(1)}</option>)}</select>
          </Field>
        </div>
        <Field label="Working title" error={f.errors.title}><input className="field" value={v.title} onChange={set('title')} maxLength={120} required /></Field>
        <Field label="Plan / shot list (just for you)" error={f.errors.notes}><textarea className="field" rows={3} value={v.notes} onChange={set('notes')} maxLength={2000} /></Field>
        <Field label="Caption" error={f.errors.caption} hint={`${v.caption.length} / 2,200 characters`}>
          <textarea className="field" rows={6} value={v.caption} onChange={set('caption')} maxLength={2200} />
        </Field>
        {ctx.d.ai_configured && <div className="-mt-2 flex justify-end"><Button size="sm" variant="secondary" disabled={busy || v.title.trim().length < 3} onClick={aiCaption}>{busy ? 'Writing…' : 'Write caption with AI'}</Button></div>}
        <Field label="Hashtags" error={f.errors.hashtags}><input className="field" value={v.hashtags} onChange={set('hashtags')} maxLength={600} /></Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Tracked link to include" hint="Counts clicks from this post in Results">
            <select className="field" value={v.link_id} onChange={set('link_id')}>
              <option value="">None</option>
              {ctx.d.links.filter((l) => l.active).map((l) => <option key={l.id} value={l.id}>/go/{l.slug} – {l.name}</option>)}
            </select>
          </Field>
          <Field label="Photo / video link (optional)" hint="Google Drive or Dropbox link to the file" error={f.errors.media_url}><input className="field" value={v.media_url} onChange={set('media_url')} maxLength={500} /></Field>
        </div>
        {post ? (
          <div className="rounded-md border border-line p-3 text-sm">
            <p className="field-label">Photo or video for auto-posting and the posting pack</p>
            {mediaPath ? (
              <p className="mb-2 flex flex-wrap items-center gap-2 text-xs">
                <Badge tone="green">Uploaded</Badge>
                <span className="font-mono">{mediaPath.split('/').pop()}</span>
                <Button size="sm" variant="ghost" onClick={async () => { try { window.open((await api<{ url: string }>(`/api/admin/marketing/posts/${post.id}/media`)).url, '_blank', 'noopener'); } catch (e) { ctx.toast(errText(e), 'err'); } }}>View</Button>
              </p>
            ) : null}
            <input type="file" accept="image/jpeg,image/png,video/mp4,video/quicktime" disabled={uploading} onChange={(e) => e.target.files?.[0] && void upload(e.target.files[0])} className="text-xs" />
            <p className="mt-1 text-xs text-muted">{uploading ? 'Uploading…' : 'JPG or PNG photo, or MP4/MOV video (reels: vertical, under 90 seconds). Stored privately.'}</p>
          </div>
        ) : (
          <p className="text-xs text-muted">Save the post to upload a photo or video for it.</p>
        )}
        {post?.publish_error && <Notice tone="warn">Auto-posting failed: {post.publish_error}</Notice>}
        {post?.published_at && <Notice>Published by the campaign bot on {fmtDate(post.published_at)}.</Notice>}
        {post?.pack_sent_at && !post.published_at && <Notice>Sent to you in the posting pack on {fmtDate(post.pack_sent_at)}.</Notice>}
        {v.status === 'posted' && <Field label="Link to the live post (optional)" error={f.errors.posted_url}><input className="field" value={v.posted_url} onChange={set('posted_url')} maxLength={500} /></Field>}
        <p className="text-xs text-muted">Only show clients, and never children, without their (or their parent or guardian&apos;s) written permission.</p>
        <div className="flex flex-wrap justify-end gap-2">
          {post && (
            <Button
              variant="danger"
              onClick={async () => {
                if (!window.confirm('Delete this post from the plan?')) return;
                try {
                  await api(`/api/admin/marketing/posts/${post.id}`, { method: 'DELETE' });
                  await ctx.reload();
                  onClose();
                } catch (e) {
                  ctx.toast(errText(e), 'err');
                }
              }}
            >
              Delete
            </Button>
          )}
          {fullText && <CopyButton text={fullText} label="Copy caption + link + tags" toast={ctx.toast} />}
          {(v.status === 'idea' || v.status === 'draft') && v.caption.trim() && (
            <Button variant="secondary" disabled={f.busy} onClick={() => void save(undefined, { status: 'ready' })} title="Marks it Ready – the campaign bot will post it or send you the pack on the day">
              Approve
            </Button>
          )}
          <Button type="submit" disabled={f.busy}>{f.busy ? 'Saving…' : 'Save'}</Button>
        </div>
      </form>
    </Drawer>
  );
}

// ------------------------------------------------------------------ reviews
function ReviewsTab({ ctx }: { ctx: Ctx }) {
  const { d, toast, reload } = ctx;
  const s = d.reviews.settings ?? { enabled: false, google_review_url: '', cooldown_days: 180 };
  const [v, setV] = useState(s);
  const [sending, setSending] = useState<string | null>(null);
  const f = useForm();
  async function save(e: FormEvent) {
    e.preventDefault();
    await f.run(async () => {
      await api('/api/admin/marketing/reviews', { method: 'PUT', body: v });
      toast('Saved');
      await reload();
    }, toast);
  }
  const sent = d.reviews.visits.filter((x) => x.request?.status === 'sent').length;
  return (
    <div className="space-y-6">
      {!d.email_configured && <Notice tone="warn">Email isn&apos;t set up on the server, so review requests can&apos;t be sent yet.</Notice>}
      <div className="grid gap-6 lg:grid-cols-[1fr_1.4fr]">
        <Panel title="Review requests">
          <form onSubmit={save} className="space-y-4">
            <Field label="Your Google review link" hint="Google Business Profile → Ask for reviews → copy the link (g.page/r/… or search.google.com/local/writereview?…)" error={f.errors.google_review_url}>
              <input className="field" value={v.google_review_url} onChange={(e) => setV({ ...v, google_review_url: e.target.value.trim() })} placeholder="https://g.page/r/…/review" maxLength={500} />
            </Field>
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" className="mt-0.5 accent-royal" checked={v.enabled} onChange={(e) => setV({ ...v, enabled: e.target.checked })} />
              <span>Send automatically the morning after each visit, to every client (once per {v.cooldown_days} days at most)</span>
            </label>
            <Field label="Don't ask the same person again for (days)">
              <input type="number" className="field !w-32" min={30} max={730} value={v.cooldown_days} onChange={(e) => setV({ ...v, cooldown_days: Number(e.target.value) || 180 })} />
            </Field>
            <div className="flex justify-end gap-2">
              <Button
                variant="secondary"
                disabled={!s.enabled || sending !== null}
                onClick={async () => {
                  setSending('run');
                  try {
                    const r = await api<{ sent: number }>('/api/admin/marketing/reviews', { body: { run: true } });
                    toast(`${r.sent} sent`);
                    await reload();
                  } catch (e) {
                    toast(errText(e), 'err');
                  } finally {
                    setSending(null);
                  }
                }}
              >
                Send due ones now
              </Button>
              <Button type="submit" disabled={f.busy}>{f.busy ? 'Saving…' : 'Save'}</Button>
            </div>
          </form>
          <div className="mt-5 space-y-2 border-t border-line pt-4 text-xs text-muted">
            <p><strong className="text-charcoal">Google&apos;s rules, built in:</strong> everyone gets the same request – no asking only happy clients (“review gating”), and no discounts or gifts for reviews. Staff and family shouldn&apos;t review the business.</p>
            <p>Clients can turn requests off with the link in the email. Reply to every review on your Google profile, good or bad.</p>
          </div>
        </Panel>
        <Panel title={`Visits in the last 3 weeks · ${sent} asked`} pad={false}>
          {d.reviews.visits.length ? (
            <ul className="divide-y divide-line text-sm">
              {d.reviews.visits.map((x) => (
                <li key={x.appointment_id} className="flex items-center justify-between gap-3 px-5 py-2.5">
                  <span className="min-w-0"><span className="font-medium">{x.customer_name}</span><span className="block text-xs text-muted">{x.service_name} · {fmtDate(x.ends_at)}</span></span>
                  {x.request ? (
                    <Badge tone={x.request.status === 'sent' ? 'green' : 'red'}>{x.request.status === 'sent' ? `Asked ${fmtDate(x.request.sent_at, false)}` : 'Failed'}</Badge>
                  ) : x.blocker ? (
                    <span className="text-right text-xs text-muted">{x.blocker}</span>
                  ) : (
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={!s.google_review_url || sending !== null}
                      title={!s.google_review_url ? 'Save your Google review link first' : undefined}
                      onClick={async () => {
                        setSending(x.appointment_id);
                        try {
                          await api('/api/admin/marketing/reviews', { body: { appointment_id: x.appointment_id } });
                          toast('Review request sent');
                          await reload();
                        } catch (e) {
                          toast(errText(e), 'err');
                        } finally {
                          setSending(null);
                        }
                      }}
                    >
                      {sending === x.appointment_id ? 'Sending…' : 'Ask for a review'}
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="p-5 text-sm text-muted">No visits in the last three weeks.</p>
          )}
        </Panel>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ campaign bot
interface BotSettingsT { enabled: boolean; draft_days_ahead: number; news_every_days: number; auto_publish_instagram: boolean; auto_publish_facebook: boolean; monday_report: boolean; alerts: boolean; report_email: string }
interface BotData {
  ready: boolean;
  settings: BotSettingsT;
  status: { email: boolean; ai: boolean; meta: { facebook: boolean; instagram: boolean }; recipients: string[] };
  this_week: string;
  waiting: { posts: Post[]; campaigns: Campaign[] };
  approved: Post[];
  events: { id: string; kind: string; summary: string; created_at: string }[];
  spend: { week_start: string; channel: 'google_ads' | 'meta_ads'; amount_cents: number }[];
}
const EVENT_TONE: Record<string, 'neutral' | 'blue' | 'green' | 'amber' | 'red' | 'sky'> = { run: 'neutral', draft: 'sky', approval_request: 'blue', pack: 'blue', publish: 'green', report: 'green', alert: 'amber', error: 'red' };
const addDaysYmd = (ymd: string, n: number) => new Date(Date.parse(`${ymd}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);

function BotTab({ ctx }: { ctx: Ctx }) {
  const b = useApi<BotData>('/api/admin/marketing/bot');
  const [busy, setBusy] = useState<string | null>(null);
  if (b.loading && !b.data) return <Loading />;
  if (b.error) return <ErrorNote message={b.error} />;
  const d = b.data!;
  const reloadAll = async () => {
    await Promise.all([b.reload(), ctx.reload()]);
  };
  async function doAction(action: 'run' | 'report') {
    setBusy(action);
    try {
      const r = await api<Record<string, number | boolean>>('/api/admin/marketing/bot', { body: { action } });
      ctx.toast(action === 'report' ? 'Report emailed to you' : `Done: ${r.drafted_posts} captions${r.drafted_email ? ', 1 news email' : ''} drafted, ${r.published} published, ${r.packed} in today's pack, ${r.alerts} alerts`);
      await reloadAll();
    } catch (e) {
      ctx.toast(errText(e), 'err');
    } finally {
      setBusy(null);
    }
  }
  async function approve(p: Post) {
    setBusy(p.id);
    try {
      await api(`/api/admin/marketing/posts/${p.id}`, { method: 'PATCH', body: { status: 'ready' } });
      ctx.toast('Approved');
      await reloadAll();
    } catch (e) {
      ctx.toast(errText(e), 'err');
    } finally {
      setBusy(null);
    }
  }
  const how = (p: Post) => {
    const s = d.settings;
    const media = /\.(jpe?g|png|mp4|mov|m4v)$/i.test(p.media_path ?? '');
    if (p.channel === 'instagram' && s.auto_publish_instagram && d.status.meta.instagram && media && p.format !== 'carousel' && p.format !== 'story') return 'Auto-posts to Instagram';
    if (p.channel === 'facebook' && s.auto_publish_facebook && d.status.meta.facebook) return 'Auto-posts to Facebook';
    return 'Emailed to you to post';
  };
  const waitingCount = d.waiting.posts.length + d.waiting.campaigns.length;

  return (
    <div className="space-y-6">
      {!d.ready && <Notice tone="warn">The campaign bot&apos;s tables aren&apos;t in the database yet. Run <code>supabase/migrations/20261215000020_campaign_bot.sql</code> in the Supabase SQL Editor, then reload.</Notice>}
      <Panel
        title={<span className="flex items-center gap-2">Campaign bot <Badge tone={d.settings.enabled ? 'green' : 'neutral'}>{d.settings.enabled ? 'On – runs every morning' : 'Off'}</Badge></span>}
        actions={
          <span className="flex flex-wrap gap-2">
            <Button size="sm" variant="secondary" disabled={busy !== null || !d.ready} onClick={() => doAction('report')}>{busy === 'report' ? 'Sending…' : 'Email me the weekly report'}</Button>
            <Button size="sm" disabled={busy !== null || !d.ready} onClick={() => doAction('run')}>{busy === 'run' ? 'Running…' : 'Run now'}</Button>
          </span>
        }
      >
        <p className="text-sm text-muted">
          Every morning at about 9:30 the bot writes captions for posts planned in the next {d.settings.draft_days_ahead} days, drafts a news email every {d.settings.news_every_days || '–'} days, and on each post&apos;s day either posts it (where you&apos;ve switched that on) or emails you a copy-ready pack. On Mondays it emails your weekly report, and it tells you when something needs a look. <strong className="text-charcoal">Nothing reaches clients until you approve it.</strong>
        </p>
        <div className="mt-4 flex flex-wrap gap-2 text-xs">
          <Badge tone={d.status.email ? 'green' : 'red'}>Email {d.status.email ? 'connected' : 'not set up'}</Badge>
          <Badge tone={d.status.ai ? 'green' : 'amber'}>AI writing {d.status.ai ? 'on' : 'not set up'}</Badge>
          <Badge tone={d.status.meta.instagram ? 'green' : 'neutral'}>Instagram auto-posting {d.status.meta.instagram ? 'connected' : 'not connected'}</Badge>
          <Badge tone={d.status.meta.facebook ? 'green' : 'neutral'}>Facebook auto-posting {d.status.meta.facebook ? 'connected' : 'not connected'}</Badge>
          <Badge>Writes to {d.status.recipients.join(', ') || 'nobody – add an email below'}</Badge>
        </div>
      </Panel>

      <div className="grid gap-6 xl:grid-cols-[1.3fr_1fr]">
        <Panel title={`Waiting for your OK (${waitingCount})`} pad={false}>
          {waitingCount === 0 ? (
            <p className="p-5 text-sm text-muted">Nothing waiting. Plan posts in the Social planner and the bot will write their captions.</p>
          ) : (
            <ul className="divide-y divide-line text-sm">
              {d.waiting.campaigns.map((c) => (
                <li key={c.id} className="flex items-start justify-between gap-3 px-5 py-3">
                  <span className="min-w-0">
                    <span className="text-xs text-muted">News email{c.created_by === 'campaign bot' ? ' · drafted by the bot' : ''}</span>
                    <span className="block font-medium">{c.subject}</span>
                  </span>
                  <Button size="sm" onClick={() => ctx.open('email', c.id)}>Review &amp; send</Button>
                </li>
              ))}
              {d.waiting.posts.map((p) => (
                <li key={p.id} className="px-5 py-3">
                  <div className="flex items-start justify-between gap-3">
                    <span className="min-w-0">
                      <span className="text-xs text-muted">{fmtDate(`${p.post_date}T12:00:00+11:00`, false)} · {CHANNEL_LABEL[p.channel]} {p.format}{p.bot_drafted_at ? ' · caption by the bot' : ''}</span>
                      <span className="block font-medium">{p.title}</span>
                    </span>
                    <span className="flex shrink-0 gap-1.5">
                      <Button size="sm" variant="secondary" onClick={() => ctx.open('social', p.id)}>Edit</Button>
                      <Button size="sm" disabled={busy !== null || !p.caption.trim()} onClick={() => approve(p)}>{busy === p.id ? '…' : 'Approve'}</Button>
                    </span>
                  </div>
                  {p.caption && <p className="mt-2 line-clamp-3 whitespace-pre-line rounded bg-mist px-3 py-2 text-xs">{p.caption}</p>}
                </li>
              ))}
            </ul>
          )}
        </Panel>
        <Panel title="Approved and scheduled" pad={false}>
          {d.approved.length ? (
            <ul className="divide-y divide-line text-sm">
              {d.approved.map((p) => (
                <li key={p.id}>
                  <button type="button" className="w-full px-5 py-2.5 text-left hover:bg-mist" onClick={() => ctx.open('social', p.id)}>
                    <span className="text-xs text-muted">{fmtDate(`${p.post_date}T12:00:00+11:00`, false)} · {CHANNEL_LABEL[p.channel]}</span>
                    <span className="block font-medium">{p.title}</span>
                    <span className="text-xs text-muted">{how(p)}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="p-5 text-sm text-muted">No approved posts coming up.</p>
          )}
        </Panel>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <AdSpendPanel d={d} ctx={ctx} reload={b.reload} />
        <BotSettingsPanel d={d} ctx={ctx} reload={b.reload} />
      </div>

      <Panel title="What the bot has done" pad={false}>
        {d.events.length ? (
          <ul className="divide-y divide-line text-sm">
            {d.events.map((e) => (
              <li key={e.id} className="flex items-start gap-3 px-5 py-2.5">
                <span className="w-28 shrink-0 text-xs text-muted">{fmtDate(e.created_at)}</span>
                <Badge tone={EVENT_TONE[e.kind] ?? 'neutral'}>{e.kind.replace('_', ' ')}</Badge>
                <span className="min-w-0">{e.summary}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="p-5 text-sm text-muted">Nothing yet. Switch the bot on, or press Run now.</p>
        )}
      </Panel>
    </div>
  );
}

function AdSpendPanel({ d, ctx, reload }: { d: BotData; ctx: Ctx; reload: () => Promise<void> }) {
  const lastWeek = addDaysYmd(d.this_week, -7);
  const [week, setWeek] = useState(lastWeek);
  const current = (ch: 'google_ads' | 'meta_ads') => d.spend.find((s) => s.week_start === week && s.channel === ch)?.amount_cents;
  const [g, setG] = useState('');
  const [m, setM] = useState('');
  const [busy, setBusy] = useState(false);
  const weeks = [0, 1, 2, 3].map((i) => addDaysYmd(d.this_week, -7 * i));
  const toCents = (v: string) => (v.trim() === '' ? null : Math.round(Number(v) * 100));
  return (
    <Panel title="Ad spend">
      <p className="mb-3 text-xs text-muted">Each Monday, type in what Google Ads and Meta Ads Manager say you spent the week before. The weekly report then shows cost per booking for each.</p>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Week starting">
          <select className="field" value={week} onChange={(e) => { setWeek(e.target.value); setG(''); setM(''); }}>
            {weeks.map((w) => <option key={w} value={w}>{w}{w === d.this_week ? ' (this week)' : w === lastWeek ? ' (last week)' : ''}</option>)}
          </select>
        </Field>
        <Field label="Google Ads ($)" hint={current('google_ads') != null ? `Saved: ${money(current('google_ads')!)}` : undefined}>
          <input type="number" min={0} step="0.01" className="field" value={g} onChange={(e) => setG(e.target.value)} placeholder={current('google_ads') != null ? String(current('google_ads')! / 100) : '0'} />
        </Field>
        <Field label="Meta ads ($)" hint={current('meta_ads') != null ? `Saved: ${money(current('meta_ads')!)}` : undefined}>
          <input type="number" min={0} step="0.01" className="field" value={m} onChange={(e) => setM(e.target.value)} placeholder={current('meta_ads') != null ? String(current('meta_ads')! / 100) : '0'} />
        </Field>
      </div>
      <div className="mt-3 flex justify-end">
        <Button
          disabled={busy || (g.trim() === '' && m.trim() === '')}
          onClick={async () => {
            setBusy(true);
            try {
              await api('/api/admin/marketing/spend', { method: 'PUT', body: { week_start: week, google_ads_cents: toCents(g), meta_ads_cents: toCents(m) } });
              setG('');
              setM('');
              ctx.toast('Saved');
              await reload();
            } catch (e) {
              ctx.toast(errText(e), 'err');
            } finally {
              setBusy(false);
            }
          }}
        >
          Save spend
        </Button>
      </div>
    </Panel>
  );
}

function BotSettingsPanel({ d, ctx, reload }: { d: BotData; ctx: Ctx; reload: () => Promise<void> }) {
  const [v, setV] = useState(d.settings);
  const f = useForm();
  const check = (k: keyof BotSettingsT, label: ReactNode, disabled = false) => (
    <label className={cx('flex items-start gap-2 text-sm', disabled && 'opacity-50')}>
      <input type="checkbox" className="mt-0.5 accent-royal" checked={Boolean(v[k])} disabled={disabled} onChange={(e) => setV({ ...v, [k]: e.target.checked })} />
      <span>{label}</span>
    </label>
  );
  return (
    <Panel title="Bot settings">
      <form
        className="space-y-3"
        onSubmit={async (e) => {
          e.preventDefault();
          await f.run(async () => {
            await api('/api/admin/marketing/bot', { method: 'PUT', body: v });
            ctx.toast('Saved');
            await reload();
          }, ctx.toast);
        }}
      >
        {check('enabled', <strong>Run the campaign bot every morning</strong>)}
        <div className="grid grid-cols-2 gap-3">
          <Field label="Write captions this many days ahead"><input type="number" min={2} max={21} className="field" value={v.draft_days_ahead} onChange={(e) => setV({ ...v, draft_days_ahead: Number(e.target.value) || 7 })} /></Field>
          <Field label="Draft a news email every (days, 0 = never)"><input type="number" min={0} max={90} className="field" value={v.news_every_days} onChange={(e) => setV({ ...v, news_every_days: Number(e.target.value) })} /></Field>
        </div>
        {check('auto_publish_instagram', <>Post approved Instagram posts automatically (needs a photo/video uploaded){!d.status.meta.instagram && <span className="block text-xs text-muted">Connect Instagram first – see the setup steps.</span>}</>, !d.status.meta.instagram)}
        {check('auto_publish_facebook', <>Post approved Facebook posts automatically{!d.status.meta.facebook && <span className="block text-xs text-muted">Connect your Facebook Page first.</span>}</>, !d.status.meta.facebook)}
        {check('monday_report', 'Email me a report every Monday')}
        {check('alerts', 'Email me when something needs a look (offer codes running out, failed sends, a quiet week)')}
        <Field label="Send the bot's emails to" hint="Leave empty to use the dashboard notification address" error={f.errors.report_email}>
          <input type="email" className="field" value={v.report_email} onChange={(e) => setV({ ...v, report_email: e.target.value })} placeholder={d.status.recipients.join(', ')} />
        </Field>
        <div className="flex justify-end"><Button type="submit" disabled={f.busy}>{f.busy ? 'Saving…' : 'Save settings'}</Button></div>
      </form>
    </Panel>
  );
}
