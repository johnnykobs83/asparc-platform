'use client';

import { useEffect, useState } from 'react';
import { api, fmtDate, useApi } from '../api';
import { Badge, Button, DataTable, Drawer, ErrorNote, KV, Loading, Notice, PageHeader, Panel, useToast, type Column } from '../ui';

const TOOL = '/admin/tools/movement';
const BAND_TONE: Record<string, 'green' | 'blue' | 'amber' | 'red' | 'neutral'> = { Excellent: 'green', Good: 'blue', Fair: 'amber', 'Needs work': 'red', 'Not rated': 'neutral' };

interface Metric { label: string; value: number; unit: string }
export interface TestCard {
  id: string;
  movement: string;
  name: string;
  score: number | null;
  band: string;
  headline_metric: Metric | null;
  video: boolean;
  created_at: string;
}
export interface Report {
  id: string;
  customer_id: string | null;
  athlete_name: string;
  athlete_email: string | null;
  status: 'draft' | 'ready';
  storage_consent: boolean;
  pdf_path: string | null;
  emailed_at: string | null;
  viewed_at: string | null;
  opted_in_at: string | null;
  opt_in_choice: string | null;
  share_expires_at: string | null;
  program_shared_at: string | null;
  link: string | null;
  link_expired: boolean;
  created_by: string | null;
  created_at: string;
  tests: TestCard[];
}
interface Exercise { id: string; name: string; dose: string; cue: string }
interface Week { weeks: string; focus: string; items: Exercise[] }
interface Detail {
  pdf: string | null;
  report: Omit<Report, 'tests'> & { program: Week[]; program_shared: Week[] | null; program_shared_by: string | null };
  tests: (TestCard & { frame: string | null; rubric: { results: { label: string; value: string }[]; findings: { label: string; value: string; status: string }[] } })[];
}

/** Says what really happened to an email, rather than assuming it went. */
const emailToast = (status: string, to: string | null) =>
  ({ sent: `Emailed to ${to}`, no_email: 'Not emailed: no email on the client’s profile', not_configured: 'Not emailed: email isn’t set up on the website', failed: 'The email failed to send. Copy the link and send it yourself.' } as Record<string, string>)[status] ?? 'Done';

export function TestRating({ t }: { t: Pick<TestCard, 'score' | 'band' | 'headline_metric'> }) {
  const hm = t.headline_metric;
  if (t.score == null && hm) return <Badge tone="blue">{hm.value}{hm.unit ? ` ${hm.unit}` : ''}</Badge>;
  return t.score == null ? <Badge>Not rated</Badge> : <Badge tone={BAND_TONE[t.band]}>{t.score} · {t.band}</Badge>;
}

export function ReportStatus({ r }: { r: Report | Detail['report'] }) {
  return (
    <span className="flex flex-wrap gap-1">
      {r.status === 'draft' ? <Badge tone="amber">Draft</Badge> : null}
      {r.program_shared_at && <Badge tone="green">Program shared</Badge>}
      {r.opted_in_at && <Badge tone="green">{r.opt_in_choice === 'paid' ? 'Paid program' : r.opt_in_choice === 'book' ? 'Booking' : 'Started program'}</Badge>}
      {r.viewed_at ? <Badge tone="sky">Viewed</Badge> : r.emailed_at ? <Badge tone="blue">Emailed</Badge> : null}
      {r.status === 'ready' && r.link_expired && <Badge tone="amber">Link expired</Badge>}
    </span>
  );
}

export const testList = (r: Report) => (
  <span className="flex flex-wrap gap-1">
    {r.tests.length ? r.tests.map((t) => <span key={t.id} className="inline-flex items-center gap-1 rounded-full bg-mist px-2 py-0.5 text-xs"><b className="font-semibold">{t.name}</b><TestRating t={t} /></span>) : <span className="text-xs text-muted">No tests yet</span>}
  </span>
);

/** Movement Analysis: opens the phone tool and lists every athlete's reports (testing sessions). */
export function MovementSection({ can }: { can: (p: string) => boolean }) {
  const data = useApi<{ reports: Report[] }>('/api/admin/movement');
  const [openId, setOpenId] = useState<string | null>(null);
  const { toast, toastNode } = useToast();
  const rows = data.data?.reports ?? [];
  const open = rows.find((r) => r.id === openId) ?? null;

  const cols: Column<Report>[] = [
    { key: 'date', header: 'Date', render: (r) => fmtDate(r.created_at, false), sortValue: (r) => r.created_at },
    { key: 'athlete', header: 'Athlete', render: (r) => <span className="font-medium">{r.athlete_name}</span>, sortValue: (r) => r.athlete_name.toLowerCase() },
    { key: 'tests', header: 'Tests', render: testList },
    { key: 'status', header: 'Status', render: (r) => <ReportStatus r={r} /> },
  ];

  return (
    <div className="space-y-6">
      {toastNode}
      <PageHeader
        title="Movement Analysis"
        description="Test an athlete on your phone (posture, jumps, sprints, squats, running...), every test saves to their profile, and one report with a PDF goes to them."
        actions={
          <a href={TOOL} className="inline-flex items-center gap-2 rounded-lg bg-royal px-4 py-2.5 text-sm font-semibold text-white hover:opacity-90">
            Open the analyser →
          </a>
        }
      />

      <Panel title="Reports" pad={false}>
        {data.loading && !data.data ? (
          <div className="p-6"><Loading /></div>
        ) : data.error ? (
          <div className="p-6"><ErrorNote message={/movement_reports|PGRST205|does not exist/i.test(data.error) ? 'The reports table isn’t in the database yet. Run supabase/migrations/20261129000018_movement_reports.sql.' : data.error} /></div>
        ) : (
          <DataTable
            rows={rows}
            columns={cols}
            search={(r) => `${r.athlete_name} ${r.athlete_email ?? ''} ${r.tests.map((t) => t.name).join(' ')}`}
            onRowClick={(r) => setOpenId(r.id)}
            initialSort={{ key: 'date', dir: 'desc' }}
            empty={<div className="p-6 text-sm text-muted">No reports yet. Open the analyser, choose the athlete and add a test.</div>}
          />
        )}
      </Panel>

      <div className="grid gap-4 md:grid-cols-3">
        <Panel title="1 · Choose the athlete">
          <p className="text-sm text-muted">Pick them from your clients or add them. Every test you analyse saves straight to their profile.</p>
        </Panel>
        <Panel title="2 · Add tests">
          <p className="text-sm text-muted">Posture photos (taken in the app), jumps, sprints, squats, running... as many as you like in one session.</p>
        </Panel>
        <Panel title="3 · Report, then program">
          <p className="text-sm text-muted">One report and PDF for the whole session. The suggested program stays here until you choose exercises and share it.</p>
        </Panel>
      </div>

      <Panel title="Getting angles you can trust">
        <ul className="list-disc space-y-1.5 pl-5 text-sm">
          <li><b>Side-on is the most accurate view.</b> Read the knee, hip and trunk on the side closest to the camera.</li>
          <li><b>Front-on angles are a screening aid</b> (knee line, pelvis, trunk side lean), not a measurement to report to a decimal.</li>
          <li>Tripod at hip height, square to the movement, 2–4 m away, whole body in frame, good light, one person in shot. Slow-mo for running, jumping and sprints.</li>
          <li><b>Posture and height:</b> take the four photos in the app (front, back, both sides): phone level at waist height, relaxed stance, fitted clothing. Measure standing and sitting height with a stadiometer or tape; date of birth and sex give growth-spurt timing for juniors.</li>
          <li>Each result shows a tracking-quality rating. If it’s fair or poor, re-film; poor tracking caps the score.</li>
        </ul>
        <p className="mt-3 text-xs text-muted">Single-camera 2D pose estimation agrees closely with lab motion capture for near-side sagittal knee angles; errors grow for hidden limbs, the ankle and the frontal plane (Wade et al., PLoS One 2023).</p>
      </Panel>

      <Notice>
        Privacy: videos and photos are analysed on the phone. They’re only stored (privately, in ASPARC’s secure storage) when you tick the athlete’s storage consent, so their report link can show them. Links expire after 30 days. Get a parent or guardian’s consent for under-18s.
      </Notice>

      <Drawer open={!!open} onClose={() => setOpenId(null)} title={open ? `${open.athlete_name} · ${fmtDate(open.created_at, false)}` : ''}>
        {open && (
          <ReportDetail
            id={open.id}
            canDelete={can('data:delete')}
            onChanged={async (msg) => { toast(msg); await data.reload(); }}
            onDeleted={async () => { setOpenId(null); toast('Report deleted'); await data.reload(); }}
            onError={(m) => toast(m, 'err')}
          />
        )}
      </Drawer>
    </div>
  );
}

export function ReportDetail({ id, canDelete, onChanged, onDeleted, onError }: { id: string; canDelete: boolean; onChanged: (msg: string) => Promise<void>; onDeleted: () => Promise<void>; onError: (m: string) => void }) {
  const d = useApi<Detail>(`/api/admin/movement/${id}`);
  const [busy, setBusy] = useState(false);
  const [q, setQ] = useState('');
  const [found, setFound] = useState<{ id: string; full_name: string; email: string | null }[]>([]);
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const [emailProgram, setEmailProgram] = useState(true);
  const r = d.data?.report;
  useEffect(() => {
    if (!r) return;
    const from = r.program_shared ?? r.program;
    setChosen(new Set(from.flatMap((w) => w.items.map((i) => i.id))));
  }, [r?.id, r?.program_shared_at, r?.program?.length]); // eslint-disable-line react-hooks/exhaustive-deps

  async function run(fn: () => Promise<unknown>, msg: string | ((r: unknown) => string)) {
    setBusy(true);
    try { const res = await fn(); await d.reload(); await onChanged(typeof msg === 'function' ? msg(res) : msg); } catch (e) { onError(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  }
  async function search(v: string) {
    setQ(v);
    if (v.trim().length < 2) return setFound([]);
    try { setFound((await api<{ clients: { id: string; full_name: string; email: string | null }[] }>(`/api/admin/clients?q=${encodeURIComponent(v)}&limit=8`)).clients); } catch { setFound([]); }
  }
  if (d.error) return <ErrorNote message={d.error} />;
  if (!d.data || !r) return <Loading />;
  const tests = d.data.tests;
  const toggle = (eid: string) => setChosen((s) => { const n = new Set(s); n.has(eid) ? n.delete(eid) : n.add(eid); return n; });

  return (
    <div className="space-y-5">
      <ReportStatus r={r} />
      <KV
        items={[
          ['Athlete email', r.athlete_email ?? '–'],
          ['Tests', String(tests.length)],
          ['Media stored', r.storage_consent ? 'Yes (with consent)' : 'No'],
          ['Emailed', fmtDate(r.emailed_at)],
          ['Viewed by athlete', fmtDate(r.viewed_at)],
          ['Program shared', r.program_shared_at ? `${fmtDate(r.program_shared_at)}${r.program_shared_by ? ` by ${r.program_shared_by}` : ''}` : 'Not yet'],
          ['Link expires', r.share_expires_at ? fmtDate(r.share_expires_at, false) : '–'],
          ['Created by', r.created_by ?? '–'],
        ]}
      />

      <div className="flex flex-wrap gap-2">
        {r.link && !r.link_expired && r.status === 'ready' && <a href={r.link} target="_blank" rel="noopener" className="inline-flex items-center rounded-lg bg-royal px-3 py-2 text-sm font-semibold text-white">Open report ↗</a>}
        {d.data.pdf && <a href={d.data.pdf} className="inline-flex items-center rounded-lg bg-royal px-3 py-2 text-sm font-semibold text-white">Download PDF ↓</a>}
        {r.customer_id && <a href={`/admin/clients?id=${r.customer_id}`} className="inline-flex items-center rounded-lg border border-line px-3 py-2 text-sm font-semibold text-ink">Edit client profile</a>}
        <a href={`${TOOL}?report=${r.id}`} className="inline-flex items-center rounded-lg border border-royal px-3 py-2 text-sm font-semibold text-royal">{r.status === 'draft' ? 'Continue in the analyser' : 'Add tests in the analyser'}</a>
        {r.status === 'ready' && r.athlete_email && <Button size="sm" variant="secondary" disabled={busy} onClick={() => run(() => api(`/api/admin/movement/${r.id}/send`, { body: { send_email: true } }), (x) => emailToast((x as { email: string }).email, r.athlete_email))}>{r.emailed_at ? 'Email a fresh link' : 'Email the report'}</Button>}
        {r.status === 'ready' && !r.athlete_email && <span className="self-center text-xs text-warn">No email on this client’s profile: add one to email the report.</span>}
        {r.status === 'ready' && <Button size="sm" variant="secondary" disabled={busy} onClick={() => run(async () => { const x = await api<{ link: string }>(`/api/admin/movement/${r.id}/send`, { body: { send_email: false } }); await navigator.clipboard.writeText(x.link).catch(() => {}); }, 'New 30-day link copied')}>Copy a fresh link</Button>}
      </div>

      <section className="space-y-2">
        <h3 className="text-sm font-semibold uppercase tracking-wide text-muted">Tests</h3>
        {tests.length === 0 && <p className="text-sm text-muted">No tests saved yet.</p>}
        <ul className="space-y-2">
          {tests.map((t) => (
            <li key={t.id} className="flex gap-3 rounded-lg border border-line p-3">
              {t.frame && <img src={t.frame} alt="" className="h-20 w-16 flex-none rounded object-cover" />}
              <div className="min-w-0 flex-1 text-sm">
                <div className="flex flex-wrap items-center gap-2"><b>{t.name}</b><TestRating t={t} /></div>
                <ul className="mt-1 text-xs text-muted">
                  {t.rubric.results.filter((x) => x.label !== 'Timing precision').slice(0, 3).map((x) => <li key={x.label}>{x.label}: <b className="text-ink">{x.value}</b></li>)}
                  {t.rubric.findings.slice(0, 3).map((f) => <li key={f.label}>{f.label}: {f.value} ({f.status === 'good' ? 'good' : f.status === 'fair' ? 'fair' : f.status === 'work' ? 'work on' : 'n/a'})</li>)}
                </ul>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section className="space-y-2 rounded-lg border border-line p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold uppercase tracking-wide text-muted">Program (staff only until shared)</h3>
          {r.program_shared_at && <Badge tone="green">Athlete can see it</Badge>}
        </div>
        {r.program.length === 0 ? (
          <p className="text-sm text-muted">The suggested program is built when the report is finished in the analyser.</p>
        ) : (
          <>
            <p className="text-xs text-muted">Tick the exercises to give the athlete. Nothing appears on their report until you share it.</p>
            {r.program.map((w) => (
              <div key={w.weeks}>
                <p className="mt-2 text-sm font-semibold">{w.weeks} <span className="font-normal text-muted">· {w.focus}</span></p>
                <ul className="mt-1 space-y-1">
                  {w.items.map((i) => (
                    <li key={w.weeks + i.id}>
                      <label className="flex cursor-pointer items-start gap-2 text-sm">
                        <input type="checkbox" className="mt-1" checked={chosen.has(i.id)} onChange={() => toggle(i.id)} />
                        <span><b>{i.name}</b> <span className="text-royal">{i.dose}</span><span className="block text-xs text-muted">{i.cue}</span></span>
                      </label>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
            {r.athlete_email && (
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={emailProgram} onChange={(e) => setEmailProgram(e.target.checked)} /> Email {r.athlete_name.split(' ')[0]} when I share it</label>
            )}
            <div className="flex flex-wrap gap-2">
              <Button size="sm" disabled={busy || chosen.size === 0} onClick={() => run(() => api(`/api/admin/movement/${r.id}/program`, { body: { items: [...chosen], send_email: emailProgram && !!r.athlete_email } }), (x) => `${r.program_shared_at ? 'Program updated' : 'Program shared with the athlete'}${emailProgram && r.athlete_email ? `. ${emailToast((x as { email: string }).email, r.athlete_email)}` : ''}`)}>
                {r.program_shared_at ? 'Update shared program' : `Share ${chosen.size} exercise${chosen.size === 1 ? '' : 's'} with the athlete`}
              </Button>
              {r.program_shared_at && <Button size="sm" variant="secondary" disabled={busy} onClick={() => run(() => api(`/api/admin/movement/${r.id}/program`, { body: { items: null } }), 'Program hidden from the athlete')}>Stop sharing</Button>}
            </div>
          </>
        )}
      </section>

      <div>
        <label htmlFor="mv-client" className="field-label">Move to another client profile</label>
        <input id="mv-client" className="field" placeholder="Search clients by name or email" value={q} onChange={(e) => search(e.target.value)} />
        {found.length > 0 && (
          <ul className="mt-2 divide-y divide-line rounded-lg border border-line text-sm">
            {found.map((c) => (
              <li key={c.id}><button type="button" className="w-full px-3 py-2 text-left hover:bg-mist" disabled={busy} onClick={() => run(() => api(`/api/admin/movement/${r.id}`, { method: 'PATCH', body: { customer_id: c.id } }), `Moved to ${c.full_name}`).then(() => { setQ(''); setFound([]); })}>{c.full_name} <span className="text-muted">{c.email ?? ''}</span></button></li>
            ))}
          </ul>
        )}
      </div>
      {canDelete && (
        <Button variant="danger" size="sm" disabled={busy} onClick={() => { if (window.confirm('Delete this report, all its tests and their stored videos, photos and PDF? This cannot be undone.')) void run(async () => { await api(`/api/admin/movement/${r.id}`, { method: 'DELETE' }); await onDeleted(); }, 'Deleted'); }}>
          Delete report
        </Button>
      )}
    </div>
  );
}

/** For the client profile drawer: that client's movement reports. */
export function ClientMovementPanel({ customerId, reports }: { customerId: string; reports?: Report[] }) {
  const data = useApi<{ reports: Report[] }>(reports ? null : `/api/admin/movement?customer_id=${customerId}`);
  if (!reports && data.error) return null;
  const rows = reports ?? data.data?.reports ?? [];
  return (
    <Panel title="Movement analysis" pad={false} actions={<a href={`${TOOL}?client=${customerId}`} className="text-sm font-semibold text-royal hover:underline">New movement analysis</a>}>
      {!reports && data.loading && !data.data ? (
        <div className="p-4"><Loading /></div>
      ) : rows.length === 0 ? (
        <p className="p-4 text-sm text-muted">No movement reports yet.</p>
      ) : (
        <ul className="divide-y divide-line text-sm">
          {rows.map((r) => (
            <li key={r.id} className="flex flex-wrap items-start justify-between gap-2 px-4 py-3">
              <span className="space-y-1">
                <span className="block"><span className="font-medium">{fmtDate(r.created_at, false)}</span> <ReportStatus r={r} /></span>
                {testList(r)}
              </span>
              <span className="flex gap-3 font-semibold">
                {r.status === 'draft' ? <a href={`${TOOL}?report=${r.id}`} className="text-royal hover:underline">Continue</a> : r.link && !r.link_expired ? <a href={r.link} target="_blank" rel="noopener" className="text-royal hover:underline">Report ↗</a> : null}
                <a href="/admin/movement" className="text-muted hover:underline">Manage</a>
              </span>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
