'use client';

import { useState } from 'react';
import { api, fmtDate, useApi } from '../api';
import { Badge, Button, DataTable, Drawer, ErrorNote, KV, Loading, Notice, PageHeader, Panel, useToast, type Column } from '../ui';

const TOOL = '/admin/tools/movement';
const NAMES: Record<string, string> = { squat: 'Squat / lunge', run: 'Running', land: 'Landing', slsq: 'Single-leg squat', hinge: 'Hip hinge', jump: 'Vertical jump', djump: 'Drop jump', sprint: 'Sprint test', posture: 'Posture and height', custom: 'Movement' };
const BAND_TONE: Record<string, 'green' | 'blue' | 'amber' | 'red' | 'neutral'> = { Excellent: 'green', Good: 'blue', Fair: 'amber', 'Needs work': 'red', 'Not rated': 'neutral' };

export interface Analysis {
  id: string;
  customer_id: string | null;
  athlete_name: string;
  athlete_email: string | null;
  movement: string;
  view: 'side' | 'front';
  score: number | null;
  band: string;
  quality: number;
  video_path: string | null;
  pdf_path: string | null;
  storage_consent: boolean;
  emailed_at: string | null;
  viewed_at: string | null;
  opted_in_at: string | null;
  opt_in_choice: string | null;
  share_expires_at: string | null;
  link: string | null;
  link_expired: boolean;
  rubric?: { headline_metric?: { label: string; value: number; unit: string } | null };
  created_by: string | null;
  created_at: string;
}

export function Rating({ a }: { a: Analysis }) {
  const hm = a.rubric?.headline_metric;
  if (a.score == null && hm) return <Badge tone="blue">{hm.value}{hm.unit ? ` ${hm.unit}` : ''} · {hm.label}</Badge>;
  return a.score == null ? <Badge>Not rated</Badge> : <Badge tone={BAND_TONE[a.band]}>{a.score} · {a.band}</Badge>;
}

export function AnalysisStatus({ a }: { a: Analysis }) {
  return (
    <span className="flex flex-wrap gap-1">
      {a.opted_in_at && <Badge tone="green">{a.opt_in_choice === 'paid' ? 'Paid program' : a.opt_in_choice === 'book' ? 'Booking' : 'Opted in'}</Badge>}
      {a.viewed_at ? <Badge tone="sky">Viewed</Badge> : a.emailed_at ? <Badge tone="blue">Emailed</Badge> : null}
      {a.link_expired && <Badge tone="amber">Link expired</Badge>}
    </span>
  );
}

/** Movement Analysis: opens the phone tool, lists saved reports and explains how to get trustworthy angles. */
export function MovementSection({ can }: { can: (p: string) => boolean }) {
  const data = useApi<{ analyses: Analysis[] }>('/api/admin/movement');
  const [openId, setOpenId] = useState<string | null>(null);
  const { toast, toastNode } = useToast();
  const rows = data.data?.analyses ?? [];
  const open = rows.find((r) => r.id === openId) ?? null;

  const cols: Column<Analysis>[] = [
    { key: 'date', header: 'Date', render: (a) => fmtDate(a.created_at, false), sortValue: (a) => a.created_at },
    { key: 'athlete', header: 'Athlete', render: (a) => <span><span className="font-medium">{a.athlete_name}</span>{!a.customer_id && <span className="block text-xs text-warn">Not on a client profile</span>}</span>, sortValue: (a) => a.athlete_name.toLowerCase() },
    { key: 'move', header: 'Movement', render: (a) => (a.movement === 'posture' ? NAMES.posture : `${NAMES[a.movement] ?? a.movement} · ${a.view === 'side' ? 'side' : 'front'}`) },
    { key: 'score', header: 'Rating', render: (a) => <Rating a={a} />, sortValue: (a) => a.score ?? -1 },
    { key: 'status', header: 'Status', render: (a) => <AnalysisStatus a={a} /> },
  ];

  return (
    <div className="space-y-6">
      {toastNode}
      <PageHeader
        title="Movement Analysis"
        description="Film a client on your phone: joint angles, a skeleton overlay, a 2D graphic, an evidence-based rating and a report you can email them."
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
          <div className="p-6"><ErrorNote message={/movement_analyses|PGRST205|does not exist/i.test(data.error) ? 'The reports table isn’t in the database yet. Run supabase/migrations/20261129000016_movement_analyses.sql.' : data.error} /></div>
        ) : (
          <DataTable
            rows={rows}
            columns={cols}
            search={(a) => `${a.athlete_name} ${a.athlete_email ?? ''} ${a.movement}`}
            onRowClick={(a) => setOpenId(a.id)}
            initialSort={{ key: 'date', dir: 'desc' }}
            empty={<div className="p-6 text-sm text-muted">No reports yet. Open the analyser, analyse a clip, then tap “Create report”.</div>}
          />
        )}
      </Panel>

      <div className="grid gap-4 md:grid-cols-3">
        <Panel title="1 · Film and analyse">
          <p className="text-sm text-muted">Record or choose a clip on your phone. AI pose estimation tracks 33 body points in every frame on the phone itself.</p>
        </Panel>
        <Panel title="2 · Create the report">
          <p className="text-sm text-muted">The rating comes from ASPARC’s evidence-based rubric; the AI writes the strengths and fixes in plain language, plus a 4-week program.</p>
        </Panel>
        <Panel title="3 · Send and follow up">
          <p className="text-sm text-muted">Email the athlete a private link (video + PDF). When they opt in, book or pay, you get a notification.</p>
        </Panel>
      </div>

      <Panel title="Getting angles you can trust">
        <ul className="list-disc space-y-1.5 pl-5 text-sm">
          <li><b>Side-on is the most accurate view.</b> Read the knee, hip and trunk on the side closest to the camera.</li>
          <li><b>Front-on angles are a screening aid</b> (knee line, pelvis, trunk side lean), not a measurement to report to a decimal.</li>
          <li>Tripod at hip height, square to the movement, 2–4 m away, whole body in frame, good light, one person in shot. 60 fps or slow-mo for running and jumping.</li>
          <li><b>Posture and height:</b> four still photos (front, back, both sides), phone level at waist height, relaxed stance, fitted clothing. Measure standing and sitting height with a stadiometer or tape; add age and sex for growth-spurt timing in juniors.</li>
          <li>Each result shows a tracking-quality rating. If it’s fair or poor, re-film; poor tracking caps the score.</li>
        </ul>
        <p className="mt-3 text-xs text-muted">Single-camera 2D pose estimation agrees closely with lab motion capture for near-side sagittal knee angles; errors grow for hidden limbs, the ankle and the frontal plane (Wade et al., PLoS One 2023).</p>
      </Panel>

      <Notice>
        Privacy: the video is analysed on the phone. It is only stored (privately, in ASPARC’s secure storage) when you tick the athlete’s storage consent, so their report link can show it. Links expire after 30 days. Get a parent or guardian’s consent for under-18s.
      </Notice>

      <Drawer open={!!open} onClose={() => setOpenId(null)} title={open ? `${open.athlete_name} · ${NAMES[open.movement] ?? open.movement}` : ''}>
        {open && (
          <AnalysisDetail
            a={open}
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

export function AnalysisDetail({ a, canDelete, onChanged, onDeleted, onError }: { a: Analysis; canDelete: boolean; onChanged: (msg: string) => Promise<void>; onDeleted: () => Promise<void>; onError: (m: string) => void }) {
  const [busy, setBusy] = useState(false);
  const [q, setQ] = useState('');
  const [found, setFound] = useState<{ id: string; full_name: string; email: string | null }[]>([]);
  async function run(fn: () => Promise<unknown>, msg: string) {
    setBusy(true);
    try { await fn(); await onChanged(msg); } catch (e) { onError(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  }
  async function search(v: string) {
    setQ(v);
    if (v.trim().length < 2) return setFound([]);
    try { setFound((await api<{ clients: { id: string; full_name: string; email: string | null }[] }>(`/api/admin/clients?q=${encodeURIComponent(v)}&limit=8`)).clients); } catch { setFound([]); }
  }
  return (
    <div className="space-y-5">
      <KV
        items={[
          ['Rating', a.score == null ? 'Not rated' : `${a.score}/100 · ${a.band}`],
          ['Movement', a.movement === 'posture' ? NAMES.posture : `${NAMES[a.movement] ?? a.movement} · ${a.view === 'side' ? 'side-on' : 'front-on'}`],
          ['Athlete email', a.athlete_email ?? '–'],
          ['Tracking quality', `${Math.round(a.quality * 100)}%`],
          ['Video stored', a.video_path ? 'Yes (with consent)' : 'No'],
          ['Emailed', fmtDate(a.emailed_at)],
          ['Viewed by athlete', fmtDate(a.viewed_at)],
          ['Opted in', a.opted_in_at ? `${fmtDate(a.opted_in_at)} (${a.opt_in_choice})` : '–'],
          ['Link expires', a.share_expires_at ? fmtDate(a.share_expires_at, false) : '–'],
          ['Created by', a.created_by ?? '–'],
        ]}
      />
      <div className="flex flex-wrap gap-2">
        {a.link && !a.link_expired && <a href={a.link} target="_blank" rel="noopener" className="inline-flex items-center rounded-lg bg-royal px-3 py-2 text-sm font-semibold text-white">Open report ↗</a>}
        {a.athlete_email && <Button size="sm" variant="secondary" disabled={busy} onClick={() => run(() => api(`/api/admin/movement/${a.id}/send`, { body: { send_email: true } }), `New link emailed to ${a.athlete_email}`)}>{a.emailed_at ? 'Email a fresh link' : 'Email the report'}</Button>}
        <Button size="sm" variant="secondary" disabled={busy} onClick={() => run(async () => { const r = await api<{ link: string }>(`/api/admin/movement/${a.id}/send`, { body: { send_email: false } }); await navigator.clipboard.writeText(r.link).catch(() => {}); }, 'New 30-day link copied')}>Copy a fresh link</Button>
      </div>
      <div>
        <label htmlFor="mv-client" className="field-label">{a.customer_id ? 'Move to another client profile' : 'Attach to a client profile'}</label>
        <input id="mv-client" className="field" placeholder="Search clients by name or email" value={q} onChange={(e) => search(e.target.value)} />
        {found.length > 0 && (
          <ul className="mt-2 divide-y divide-line rounded-lg border border-line text-sm">
            {found.map((c) => (
              <li key={c.id}><button type="button" className="w-full px-3 py-2 text-left hover:bg-mist" disabled={busy} onClick={() => run(() => api(`/api/admin/movement/${a.id}`, { method: 'PATCH', body: { customer_id: c.id } }), `Attached to ${c.full_name}`).then(() => { setQ(''); setFound([]); })}>{c.full_name} <span className="text-muted">{c.email ?? ''}</span></button></li>
            ))}
          </ul>
        )}
        {a.customer_id && <button type="button" className="mt-2 text-xs font-semibold text-muted hover:underline" disabled={busy} onClick={() => run(() => api(`/api/admin/movement/${a.id}`, { method: 'PATCH', body: { customer_id: null } }), 'Removed from the client profile')}>Remove from client profile</button>}
      </div>
      {canDelete && (
        <Button variant="danger" size="sm" disabled={busy} onClick={() => { if (window.confirm('Delete this report and its stored video and PDF? This cannot be undone.')) void run(async () => { await api(`/api/admin/movement/${a.id}`, { method: 'DELETE' }); await onDeleted(); }, 'Deleted'); }}>
          Delete report
        </Button>
      )}
    </div>
  );
}

/** For the client profile drawer: that client's movement reports. */
export function ClientMovementPanel({ customerId }: { customerId: string }) {
  const data = useApi<{ analyses: Analysis[] }>(`/api/admin/movement?customer_id=${customerId}`);
  if (data.error) return null;
  const rows = data.data?.analyses ?? [];
  return (
    <Panel title="Movement analyses" pad={false} actions={<a href={TOOL} className="text-sm font-semibold text-royal hover:underline">New analysis</a>}>
      {data.loading && !data.data ? (
        <div className="p-4"><Loading /></div>
      ) : rows.length === 0 ? (
        <p className="p-4 text-sm text-muted">No movement analyses yet.</p>
      ) : (
        <ul className="divide-y divide-line text-sm">
          {rows.map((a) => (
            <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
              <span>
                <span className="font-medium">{NAMES[a.movement] ?? a.movement}</span> <span className="text-muted">· {fmtDate(a.created_at, false)}</span>
                <span className="mt-1 flex flex-wrap gap-1"><Rating a={a} /><AnalysisStatus a={a} /></span>
              </span>
              <span className="flex gap-3 font-semibold">
                {a.link && !a.link_expired ? <a href={a.link} target="_blank" rel="noopener" className="text-royal hover:underline">Report ↗</a> : <a href="/admin/movement" className="text-muted hover:underline">Manage</a>}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
