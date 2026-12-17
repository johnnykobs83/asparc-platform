'use client';

import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import type { PerfCustomTest } from '@/lib/db/types';
import { DOMAINS, EXERCISES, REFS, type DomainKey, type TestDef } from '@/lib/performance/catalog';
import { buildCatalog, CustomTestInput, type Catalog, type NormIn } from '@/lib/performance/custom-defs';
import { normFor, rateCut, ratePercentile } from '@/lib/performance/evaluate';
import { api, ApiError, fmtDate, fmtMoney, getParam, setParam, useApi } from '../api';
import { Badge, Button, DataTable, Drawer, ErrorNote, KV, Loading, Notice, PageHeader, Panel, Select, useToast, type Column } from '../ui';

// ------------------------------------------------------------------ shapes from the API
interface Team { id: string; name: string; age_group: string | null; season: string | null; signup_open: boolean; signup_link: string | null; athletes: number }
interface Athlete { id: string; customer_id: string; full_name: string; email: string | null; date_of_birth: string | null; age: number | null; sex: 'M' | 'F' | null; position: string | null; dominant_leg: string | null; team_id: string | null; team_name: string | null; status: string }
interface SessionRow { id: string; name: string; date: string; status: 'draft' | 'in_progress' | 'completed'; team_id: string | null; team_name: string | null; tests: string[]; athlete_ids: string[]; location: string | null; reports: number }
interface Result { customer_id: string; test_key: string; value: number; trials: number[]; extra: { points?: { load: number; velocity: number }[] } | null; status: string; pain_flag: boolean }
interface Week { weeks: string; focus: string; items: { id: string; name: string; dose: string; cue: string }[] }
interface ReportRow {
  id: string; session_id: string; customer_id: string | null; athlete_name: string; athlete_email: string | null; status: string;
  link: string | null; link_expired: boolean; emailed_at: string | null; viewed_at: string | null; opted_in_at: string | null; opt_in_choice: string | null;
  purchase_service_id: string | null; purchase_clicked_at: string | null; program: Week[]; program_shared: Week[] | null; program_shared_at: string | null;
  offer_service_ids: string[]; created_at: string; session_name?: string; session_date?: string | null; profile?: Partial<Record<DomainKey, number>>;
}
interface Finding { key: string; label: string; value: string; target: string; status: string; progress?: string; basis: string }
interface DomainR { domain: DomainKey; name: string; score: number | null; band: string; findings: Finding[]; results: { label: string; value: string; note?: string }[] }
interface ReportDetailT { report: ReportRow; evaluation: { domains: DomainR[]; profile: Partial<Record<DomainKey, number>> }; narrative: { headline: string; summary: string; source: string }; services: { id: string; name: string; price_cents: number | null; price_unit: string | null }[] }

const STATUS_TONE: Record<string, 'green' | 'amber' | 'red' | 'neutral'> = { good: 'green', fair: 'amber', work: 'red', na: 'neutral' };
const BAND_TONE: Record<string, 'green' | 'blue' | 'amber' | 'red' | 'neutral'> = { Excellent: 'green', Good: 'blue', Fair: 'amber', 'Needs work': 'red', 'Not rated': 'neutral' };
const SESSION_TONE = { draft: 'neutral', in_progress: 'amber', completed: 'green' } as const;
const emailToast = (status: string, to: string | null) =>
  ({ sent: `Emailed to ${to}`, no_email: 'Not emailed: no email on the client’s profile', not_configured: 'Not emailed: email isn’t set up on the website', failed: 'The email failed to send. Copy the link and send it yourself.' } as Record<string, string>)[status] ?? 'Done';
const DOMAIN_NAME = Object.fromEntries(DOMAINS.map((d) => [d.key, d.name])) as Record<DomainKey, string>;

export function ProfileChips({ p }: { p: Partial<Record<DomainKey, number>> | undefined }) {
  const ks = DOMAINS.filter((d) => typeof p?.[d.key] === 'number');
  if (!ks.length) return <span className="text-xs text-muted">Not rated yet</span>;
  return (
    <span className="flex flex-wrap gap-1">
      {ks.map((d) => { const v = p![d.key]!; return <Badge key={d.key} tone={v >= 85 ? 'green' : v >= 70 ? 'blue' : v >= 50 ? 'amber' : 'red'}>{d.name.split(' ')[0]} {v}</Badge>; })}
    </span>
  );
}

type Tab = 'squad' | 'sessions' | 'athletes' | 'library';
type CustomRow = PerfCustomTest & { in_use: boolean };

/** Built-in tests plus the ones staff built, shared by every tab. */
type Cat = Catalog & { visible: TestDef[] };
const withVisible = (c: Catalog): Cat => ({ ...c, visible: c.tests.filter((t) => !t.hidden) });
const CatCtx = createContext<Cat>(withVisible(buildCatalog([])));
const useCat = () => useContext(CatCtx);

/** Performance Testing: squads, testing sessions, results entry, research-rated reports and programs to buy. */
export function PerformanceSection({ can }: { can: (p: string) => boolean }) {
  const data = useApi<{ teams: Team[]; athletes: Athlete[]; sessions: SessionRow[]; custom_tests: CustomRow[] }>('/api/admin/performance');
  const custom = useMemo(() => data.data?.custom_tests ?? [], [data.data]);
  const cat = useMemo(() => withVisible(buildCatalog(custom)), [custom]);
  const [tab, setTab] = useState<Tab>('squad');
  const [openSession, setOpenSession] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [prefill, setPrefill] = useState<PickClient | null>(null);
  const { toast, toastNode } = useToast();
  // Opened from a client profile ("Start a testing session"): new session with that client picked.
  useEffect(() => {
    const id = getParam('test_client');
    if (!id) return;
    setParam('test_client', null);
    api<{ client: { id: string; full_name: string; email: string | null } }>(`/api/admin/performance/athletes/${id}`)
      .then((h) => { setPrefill({ id: h.client.id, full_name: h.client.full_name, email: h.client.email, phone: null, age: null, sport: null, athlete: null }); setTab('sessions'); setCreating(true); })
      .catch(() => undefined);
  }, []);
  const teams = data.data?.teams ?? [], athletes = data.data?.athletes ?? [], sessions = data.data?.sessions ?? [];
  const notReady = data.error && /perf_|PGRST205|does not exist/i.test(data.error);

  return (
    <CatCtx.Provider value={cat}>
    <div className="space-y-6">
      {toastNode}
      <PageHeader
        title="Performance Testing"
        description="Run a testing day for a squad or one athlete, enter results, and send each athlete a report that compares them with published research norms for their age and sex, tracks their progress, and offers programs they can buy."
        actions={<Button onClick={() => { setTab('sessions'); setCreating(true); }}>New testing session</Button>}
      />
      <nav className="flex flex-wrap gap-2" aria-label="Performance testing">
        {([['squad', 'Squad overview'], ['sessions', `Sessions (${sessions.length})`], ['athletes', `Athletes & teams (${athletes.length})`], ['library', `Tests & evidence (${cat.visible.length})`]] as [Tab, string][]).map(([k, l]) => (
          <button key={k} type="button" onClick={() => setTab(k)} className={`rounded-full px-4 py-2 text-sm font-semibold ${tab === k ? 'bg-royal text-white' : 'bg-white text-ink ring-1 ring-line hover:bg-mist'}`}>{l}</button>
        ))}
      </nav>

      {data.loading && !data.data ? <Loading /> : notReady ? (
        <ErrorNote message="The performance testing tables aren’t in the database yet. Run the Performance Testing migrations in supabase/migrations (20261218000022 and 20261218000023)." />
      ) : data.error ? <ErrorNote message={data.error} /> : (
        <>
          {tab === 'squad' && <SquadTab teams={teams} />}
          {tab === 'sessions' && <SessionsTab sessions={sessions} teams={teams} prefill={prefill} creating={creating} setCreating={setCreating} onOpen={setOpenSession} onCreated={async (id) => { await data.reload(); setOpenSession(id); toast('Session created: enter results'); }} onError={(m) => toast(m, 'err')} />}
          {tab === 'athletes' && <AthletesTab teams={teams} athletes={athletes} canDelete={can('data:delete')} onChanged={async (m) => { toast(m); await data.reload(); }} onError={(m) => toast(m, 'err')} />}
          {tab === 'library' && <LibraryTab custom={custom} canDelete={can('data:delete')} onChanged={async (m) => { toast(m); await data.reload(); }} onError={(m) => toast(m, 'err')} />}
        </>
      )}

      <Drawer wide open={!!openSession} onClose={() => { setOpenSession(null); void data.reload(); }} title={sessions.find((s) => s.id === openSession)?.name ?? 'Testing session'}>
        {openSession && <SessionDetail id={openSession} canDelete={can('data:delete')} onToast={toast} onDeleted={async () => { setOpenSession(null); toast('Session deleted'); await data.reload(); }} />}
      </Drawer>
    </div>
    </CatCtx.Provider>
  );
}

// ------------------------------------------------------------------ squad overview
function SquadTab({ teams }: { teams: Team[] }) {
  const [team, setTeam] = useState('');
  const d = useApi<{ athletes: (Athlete & { tested: number; last_tested: string | null; profile: Partial<Record<DomainKey, number>>; flags: string[] })[]; leaderboards: { test_key: string; name: string; unit: string; rows: { customer_id: string; name: string; value: number; date: string }[] }[]; squad_profile: Partial<Record<DomainKey, number>> }>(`/api/admin/performance/squad${team ? `?team_id=${team}` : ''}`);
  const [board, setBoard] = useState('');
  const lb = d.data?.leaderboards ?? [];
  const current = lb.find((l) => l.test_key === board) ?? lb[0];
  type Row = NonNullable<typeof d.data>['athletes'][number];
  const cols: Column<Row>[] = [
    { key: 'name', header: 'Athlete', render: (a) => <span className="font-medium">{a.full_name}</span>, sortValue: (a) => a.full_name.toLowerCase() },
    { key: 'team', header: 'Team', render: (a) => a.team_name ?? '–' },
    { key: 'age', header: 'Age', render: (a) => (a.age ?? '–'), sortValue: (a) => a.age ?? 0 },
    { key: 'last', header: 'Last tested', render: (a) => (a.last_tested ? fmtDate(a.last_tested, false) : 'Never'), sortValue: (a) => a.last_tested ?? '' },
    { key: 'profile', header: 'Profile', render: (a) => <ProfileChips p={a.profile} /> },
    { key: 'flags', header: 'Priorities', render: (a) => (a.flags.length ? <span className="text-xs text-danger">{a.flags.slice(0, 3).join(', ')}{a.flags.length > 3 ? ` +${a.flags.length - 3}` : ''}</span> : <span className="text-xs text-muted">None</span>), sortValue: (a) => a.flags.length },
  ];
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <Select label="Team" value={team} onChange={setTeam} options={[['', 'All athletes'], ...teams.map((t) => [t.id, t.name] as [string, string])]} />
        {d.data && <ProfileChips p={d.data.squad_profile} />}
        {d.data && Object.keys(d.data.squad_profile).length > 0 && <span className="text-xs text-muted">Squad average of each athlete’s latest results (domains with a research norm or ASPARC target).</span>}
      </div>
      <Panel title="Athletes" pad={false}>
        {d.loading && !d.data ? <div className="p-6"><Loading /></div> : d.error ? <div className="p-6"><ErrorNote message={d.error} /></div> : (
          <DataTable rows={d.data!.athletes} columns={cols} search={(a) => `${a.full_name} ${a.team_name ?? ''}`} initialSort={{ key: 'flags', dir: 'desc' }} empty={<div className="p-6 text-sm text-muted">No athletes yet. Add them under Athletes &amp; teams, or share a team’s sign-up link.</div>} />
        )}
      </Panel>
      <Panel title="Leaderboard" actions={lb.length ? <Select label="Test" value={current?.test_key ?? ''} onChange={setBoard} options={lb.map((l) => [l.test_key, l.name] as [string, string])} /> : undefined}>
        {!current ? <p className="text-sm text-muted">Leaderboards appear once results are saved.</p> : (
          <ol className="divide-y divide-line text-sm">
            {current.rows.map((r, i) => (
              <li key={r.customer_id} className="flex items-center justify-between gap-3 py-2">
                <span><b className="mr-2 inline-block w-6 text-royal">{i + 1}</b>{r.name}</span>
                <span className="font-semibold">{r.value}{current.unit === '°' ? '°' : ` ${current.unit}`} <span className="font-normal text-muted">· {fmtDate(r.date, false)}</span></span>
              </li>
            ))}
          </ol>
        )}
      </Panel>
    </div>
  );
}

// ------------------------------------------------------------------ sessions
function TestPicker({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const { visible, tests: all } = useCat();
  const set = new Set(value);
  const toggle = (k: string) => { const n = new Set(set); n.has(k) ? n.delete(k) : n.add(k); onChange(all.map((t) => t.key).filter((x) => n.has(x))); };
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {DOMAINS.map((d) => (
        <fieldset key={d.key} className="rounded-lg border border-line p-3">
          <legend className="px-1 text-xs font-semibold uppercase tracking-wide text-muted">{d.name}</legend>
          {visible.filter((t) => t.domain === d.key).map((t) => (
            <label key={t.key} className="flex items-center gap-2 py-0.5 text-sm">
              <input type="checkbox" checked={set.has(t.key)} onChange={() => toggle(t.key)} />
              <span>{t.name}{t.norms.length ? <span className="ml-1 text-[10px] font-semibold uppercase text-success">{t.custom ? 'benchmark' : 'norms'}</span> : null}{t.custom ? <span className="ml-1 text-[10px] font-semibold uppercase text-royal">yours</span> : null}</span>
            </label>
          ))}
        </fieldset>
      ))}
    </div>
  );
}

// ------------------------------------------------------------------ pick from the client database
interface PickClient { id: string; full_name: string; email: string | null; phone: string | null; age: number | null; sport: string | null; athlete: { sex: 'M' | 'F' | null; team_name: string | null; status: string } | null }

/** Search all current clients (name, email or mobile) and pick one. Empty search lists the most recent. */
function ClientSearch({ onPick, exclude = [], placeholder = 'Search clients by name, email, mobile or sport' }: { onPick: (c: PickClient) => void; exclude?: string[]; placeholder?: string }) {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [list, setList] = useState<PickClient[]>([]);
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    if (!open) return;
    let live = true;
    setLoading(true);
    const t = setTimeout(() => {
      api<{ clients: PickClient[] }>(`/api/admin/performance/clients?limit=12${q.trim() ? `&q=${encodeURIComponent(q.trim())}` : ''}`)
        .then((r) => { if (live) setList(r.clients); })
        .catch(() => { if (live) setList([]); })
        .finally(() => { if (live) setLoading(false); });
    }, q ? 200 : 0);
    return () => { live = false; clearTimeout(t); };
  }, [q, open]);
  const shown = list.filter((c) => !exclude.includes(c.id));
  return (
    <div className="relative">
      <input className="field" role="combobox" aria-expanded={open} aria-label="Search clients" placeholder={placeholder} value={q} onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 150)} onChange={(e) => { setQ(e.target.value); setOpen(true); }} />
      {open && (
        <ul className="absolute z-20 mt-1 max-h-72 w-full overflow-y-auto rounded-lg border border-line bg-white text-sm shadow-lg" role="listbox">
          {!q && <li className="px-3 pt-2 text-[11px] font-semibold uppercase tracking-wide text-muted">Recent clients</li>}
          {loading && !shown.length ? <li className="px-3 py-2 text-muted">Searching…</li> : shown.length === 0 ? <li className="px-3 py-2 text-muted">{q ? 'No clients match. Add new clients under Athletes & teams or Clients.' : 'No clients yet.'}</li> : shown.map((c) => (
            <li key={c.id}>
              <button type="button" role="option" aria-selected={false} className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left hover:bg-mist" onMouseDown={(e) => e.preventDefault()} onClick={() => { onPick(c); setQ(''); }}>
                <span><b>{c.full_name}</b><span className="block text-xs text-muted">{[c.age != null ? `${c.age} y` : null, c.sport, c.email ?? c.phone].filter(Boolean).join(' · ')}</span></span>
                {c.athlete ? <Badge tone="blue">{c.athlete.team_name ?? 'Athlete'}</Badge> : <Badge>Client</Badge>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const PRESETS: [string, string[]][] = [
  ['Junior football battery', ['height_cm', 'sitting_height_cm', 'body_mass_kg', 'sprint_10m', 'sprint_30m', 'broad_jump', 'sl_broad_jump_left', 'sl_broad_jump_right', 'shuttle_20m', 'knee_to_wall_left', 'knee_to_wall_right', 'sit_and_reach']],
  ['Senior football battery', ['body_mass_kg', 'sprint_10m', 'sprint_40m', 'max_velocity', 'broad_jump', 'sl_broad_jump_left', 'sl_broad_jump_right', 't_test', 'yoyo_ir1', 'knee_to_wall_left', 'knee_to_wall_right', 'hip_ir_left', 'hip_ir_right', 'hip_er_left', 'hip_er_right', 'squat_lv']],
  ['Mobility screen', ['knee_to_wall_left', 'knee_to_wall_right', 'hip_ir_left', 'hip_ir_right', 'hip_er_left', 'hip_er_right', 'hip_abd_left', 'hip_abd_right', 'sit_and_reach']],
];

function SessionsTab({ sessions, teams, creating, setCreating, prefill, onOpen, onCreated, onError }: { sessions: SessionRow[]; teams: Team[]; creating: boolean; setCreating: (v: boolean) => void; prefill: PickClient | null; onOpen: (id: string) => void; onCreated: (id: string) => Promise<void>; onError: (m: string) => void }) {
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Australia/Melbourne' });
  const [f, setF] = useState({ name: '', date: today, team_id: '', location: '', surface: '', tester: '', tests: PRESETS[0][1] });
  const [picked, setPicked] = useState<PickClient[]>([]);
  useEffect(() => { if (prefill) setPicked((p) => (p.some((x) => x.id === prefill.id) ? p : [...p, prefill])); }, [prefill]);
  const [busy, setBusy] = useState(false);
  const cols: Column<SessionRow>[] = [
    { key: 'date', header: 'Date', render: (s) => fmtDate(s.date, false), sortValue: (s) => s.date },
    { key: 'name', header: 'Session', render: (s) => <span className="font-medium">{s.name}</span>, sortValue: (s) => s.name.toLowerCase() },
    { key: 'team', header: 'Team', render: (s) => s.team_name ?? 'Individuals' },
    { key: 'n', header: 'Athletes · tests', render: (s) => `${s.athlete_ids.length} · ${s.tests.length}` },
    { key: 'status', header: 'Status', render: (s) => <span className="flex gap-1"><Badge tone={SESSION_TONE[s.status]}>{s.status.replace('_', ' ')}</Badge>{s.reports ? <Badge tone="blue">{s.reports} report{s.reports === 1 ? '' : 's'}</Badge> : null}</span> },
  ];
  async function create() {
    setBusy(true);
    try {
      const r = await api<{ session: { id: string } }>('/api/admin/performance/sessions', { body: { ...f, team_id: f.team_id || null, location: f.location || null, surface: f.surface || null, tester: f.tester || null, athlete_ids: picked.map((c) => c.id) } });
      setCreating(false);
      setF((x) => ({ ...x, name: '' }));
      setPicked([]);
      await onCreated(r.session.id);
    } catch (e) { onError(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  }
  return (
    <div className="space-y-6">
      {creating && (
        <Panel title="New testing session" actions={<Button size="sm" variant="ghost" onClick={() => setCreating(false)}>Cancel</Button>}>
          <div className="grid gap-3 sm:grid-cols-2">
            <div><label className="field-label" htmlFor="ps-name">Name</label><input id="ps-name" className="field" placeholder="e.g. Pre-season testing" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></div>
            <div><label className="field-label" htmlFor="ps-date">Date</label><input id="ps-date" type="date" className="field" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></div>
            <div><label className="field-label" htmlFor="ps-team">Team</label>
              <select id="ps-team" className="field" value={f.team_id} onChange={(e) => setF({ ...f, team_id: e.target.value })}>
                <option value="">No team: pick clients below</option>{teams.map((t) => <option key={t.id} value={t.id}>{t.name} ({t.athletes})</option>)}
              </select>
            </div>
            <div><label className="field-label" htmlFor="ps-loc">Location and surface</label><div className="flex gap-2"><input id="ps-loc" className="field" placeholder="Location" value={f.location} onChange={(e) => setF({ ...f, location: e.target.value })} /><input className="field" placeholder="Surface" aria-label="Surface" value={f.surface} onChange={(e) => setF({ ...f, surface: e.target.value })} /></div></div>
          </div>
          <div className="mt-4 space-y-2">
            <p className="field-label !mb-0">{f.team_id ? 'Add other clients (optional)' : 'Clients to test'}</p>
            <ClientSearch exclude={picked.map((c) => c.id)} onPick={(c) => setPicked([...picked, c])} />
            {picked.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {picked.map((c) => (
                  <span key={c.id} className="inline-flex items-center gap-1 rounded-full bg-royal px-3 py-1 text-sm text-white">
                    {c.full_name}
                    <button type="button" aria-label={`Remove ${c.full_name}`} className="ml-1 opacity-80 hover:opacity-100" onClick={() => setPicked(picked.filter((x) => x.id !== c.id))}>×</button>
                  </span>
                ))}
              </div>
            )}
            <p className="text-xs text-muted">Pick from your current clients. Anyone tested gets a testing profile, so their results go straight onto their client profile.{f.team_id ? ' The team’s active athletes are included automatically.' : ''}</p>
          </div>
          <div className="mt-4 space-y-2">
            <div className="flex flex-wrap items-center gap-2"><span className="field-label !mb-0">Tests</span>{PRESETS.map(([n, t]) => <Button key={n} size="sm" variant="secondary" onClick={() => setF({ ...f, tests: t })}>{n}</Button>)}</div>
            <TestPicker value={f.tests} onChange={(tests) => setF({ ...f, tests })} />
          </div>
          <div className="mt-4"><Button disabled={busy || f.name.trim().length < 2 || (!f.team_id && !picked.length) || !f.tests.length} onClick={create}>Create and enter results</Button></div>
        </Panel>
      )}
      <Panel title="Testing sessions" pad={false}>
        <DataTable rows={sessions} columns={cols} search={(s) => `${s.name} ${s.team_name ?? ''} ${s.location ?? ''}`} onRowClick={(s) => onOpen(s.id)} initialSort={{ key: 'date', dir: 'desc' }} empty={<div className="p-6 text-sm text-muted">No sessions yet. Create one to start entering results.</div>} />
      </Panel>
    </div>
  );
}

/** Text a coach types into a results cell, read back into trials or points. */
function parseCell(t: TestDef, raw: string): { value?: number | null; trials?: number[]; extra?: { points: { load: number; velocity: number }[] } } | 'bad' {
  const s = raw.trim();
  if (!s) return { value: null };
  if (t.key === 'squat_lv') {
    const pts = s.split(/[,;]/).map((x) => x.trim()).filter(Boolean).map((x) => x.split('@').map((y) => Number(y.trim())));
    if (pts.length === 1 && pts[0].length === 1 && isFinite(pts[0][0])) return { value: pts[0][0] };
    if (pts.some((p) => p.length !== 2 || !p.every(isFinite))) return 'bad';
    return { extra: { points: pts.map(([load, velocity]) => ({ load, velocity })) } };
  }
  const nums = s.split(/[,;\s]+/).filter(Boolean).map(Number);
  if (nums.some((n) => !isFinite(n))) return 'bad';
  if (t.key === 'rast') return { trials: nums };
  if (nums.length > 1 && t.trials === 'best') return { trials: nums };
  return { value: nums[0] };
}
const cellText = (t: TestDef, r: Result | undefined) => {
  if (!r) return '';
  if (t.key === 'squat_lv' && r.extra?.points?.length) return r.extra.points.map((p) => `${p.load}@${p.velocity}`).join(', ');
  if (r.trials?.length > 1 || (t.key === 'rast' && r.trials?.length)) return r.trials.join(', ');
  return String(r.value);
};

function SessionDetail({ id, canDelete, onToast, onDeleted }: { id: string; canDelete: boolean; onToast: (m: string, tone?: 'ok' | 'err') => void; onDeleted: () => Promise<void> }) {
  const d = useApi<{ session: SessionRow & { surface: string | null; tester: string | null; notes: string | null }; athletes: Athlete[]; results: Result[]; reports: ReportRow[] }>(`/api/admin/performance/sessions/${id}`);
  const [cells, setCells] = useState<Record<string, string>>({});
  const [dirty, setDirty] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [editTests, setEditTests] = useState(false);
  const [openReport, setOpenReport] = useState<string | null>(null);
  const { test: TEST } = useCat();
  const s = d.data?.session;
  const tests = useMemo(() => (s?.tests ?? []).map((k) => TEST[k]).filter(Boolean), [s?.tests, TEST]);
  useEffect(() => {
    if (!d.data) return;
    const c: Record<string, string> = {};
    for (const r of d.data.results) if (TEST[r.test_key]) c[`${r.customer_id}|${r.test_key}`] = cellText(TEST[r.test_key], r);
    setCells(c);
    setDirty(new Set());
  }, [d.data, TEST]);

  async function run<T>(fn: () => Promise<T>, msg: string | ((r: T) => string)) {
    setBusy(true);
    try { const r = await fn(); await d.reload(); onToast(typeof msg === 'function' ? msg(r) : msg); return r; } catch (e) { onToast(e instanceof Error ? e.message : String(e), 'err'); } finally { setBusy(false); }
  }
  async function save() {
    const results: Record<string, unknown>[] = [];
    for (const k of dirty) {
      const [customer_id, test_key] = k.split('|');
      const p = parseCell(TEST[test_key], cells[k] ?? '');
      if (p === 'bad') { onToast(`${TEST[test_key].name}: couldn’t read “${cells[k]}”`, 'err'); return; }
      results.push({ customer_id, test_key, ...p });
    }
    await run(() => api<{ saved: number; removed: number; errors: { test_key: string; message: string }[] }>(`/api/admin/performance/sessions/${id}/results`, { body: { results } }), (r) => (r.errors.length ? `Saved ${r.saved}. Not saved: ${r.errors.map((e) => e.message).join('; ')}` : `Saved ${r.saved} result${r.saved === 1 ? '' : 's'}`));
  }

  if (d.error) return <ErrorNote message={d.error} />;
  if (!d.data || !s) return <Loading />;
  const athletes = d.data.athletes;
  const reportFor = (cid: string) => d.data!.reports.find((r) => r.customer_id === cid);
  const missingSex = athletes.filter((a) => !a.sex).length;
  const missingDob = athletes.filter((a) => a.age == null).length;

  return (
    <div className="space-y-5">
      <KV items={[['Date', fmtDate(s.date, false)], ['Status', <Badge key="s" tone={SESSION_TONE[s.status]}>{s.status.replace('_', ' ')}</Badge>], ['Location', [s.location, s.surface].filter(Boolean).join(' · ') || '–'], ['Athletes', String(athletes.length)]]} />
      {(missingSex > 0 || missingDob > 0) && (
        <Notice tone="warn">{missingSex ? `${missingSex} athlete${missingSex === 1 ? ' has' : 's have'} no sex recorded` : ''}{missingSex && missingDob ? ' and ' : ''}{missingDob ? `${missingDob} no date of birth` : ''}. Without them, results are tracked against the athlete’s own previous tests only, because norms are age- and sex-specific. Pick sex in the grid below; add a date of birth on the client’s profile (click their name).</Notice>
      )}

      <section className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold uppercase tracking-wide text-muted">Results</h3>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="secondary" onClick={() => setEditTests((x) => !x)}>{editTests ? 'Done' : 'Change tests'}</Button>
            <Button size="sm" disabled={busy || !dirty.size} onClick={save}>{dirty.size ? `Save ${dirty.size} change${dirty.size === 1 ? '' : 's'}` : 'Saved'}</Button>
          </div>
        </div>
        {editTests && <TestPicker value={s.tests} onChange={(t) => void run(() => api(`/api/admin/performance/sessions/${id}`, { method: 'PATCH', body: { tests: t } }), 'Tests updated')} />}
        <p className="text-xs text-muted">Type one value, or several trials separated by commas (we keep the best). RAST: the six sprint times. Squat VBT: load@velocity pairs, e.g. <code>40@1.18, 60@0.97, 80@0.72</code>. Clear a cell to remove a result.</p>
        <div className="overflow-x-auto rounded-lg border border-line bg-white">
          <table className="min-w-full text-sm">
            <thead className="bg-mist text-left text-xs uppercase text-muted">
              <tr><th className="sticky left-0 bg-mist px-3 py-2">Athlete</th>{tests.map((t) => <th key={t.key} className="whitespace-nowrap px-2 py-2" title={`${t.name} (${t.unit})`}>{t.short}<span className="block normal-case">{t.unit}</span></th>)}</tr>
            </thead>
            <tbody className="divide-y divide-line">
              {athletes.map((a) => (
                <tr key={a.customer_id}>
                  <td className="sticky left-0 whitespace-nowrap bg-white px-3 py-1.5 font-medium">
                    <a href={`/admin/clients?id=${a.customer_id}`} className="hover:underline">{a.full_name}</a>
                    <span className="flex items-center gap-1 text-xs font-normal text-muted">
                      {a.age != null ? `${a.age} y` : <span className="text-warn">no DOB</span>}
                      {a.sex ? ` · ${a.sex}` : (
                        <select aria-label={`${a.full_name}: sex`} className="rounded border border-warn px-1 py-0 text-xs text-warn" value="" onChange={(e) => void run(() => api(`/api/admin/performance/athletes/${a.customer_id}`, { method: 'PATCH', body: { sex: e.target.value } }), 'Saved')}>
                          <option value="">sex?</option><option value="M">M</option><option value="F">F</option>
                        </select>
                      )}
                    </span>
                  </td>
                  {tests.map((t) => {
                    const k = `${a.customer_id}|${t.key}`;
                    return (
                      <td key={t.key} className="px-1 py-1">
                        <input aria-label={`${a.full_name}: ${t.name}`} inputMode={t.key === 'squat_lv' ? 'text' : 'decimal'} className={`w-24 rounded border px-2 py-1 text-sm ${dirty.has(k) ? 'border-royal bg-[#eef3f9]' : 'border-line'}`} value={cells[k] ?? ''} onChange={(e) => { setCells({ ...cells, [k]: e.target.value }); setDirty(new Set(dirty).add(k)); }} />
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="max-w-md">
          <ClientSearch placeholder="Add a client to this session: search name, email or mobile" exclude={s.athlete_ids} onPick={(c) => void run(() => api(`/api/admin/performance/sessions/${id}`, { method: 'PATCH', body: { athlete_ids: [...s.athlete_ids, c.id] } }), `${c.full_name} added`)} />
        </div>
      </section>

      <section className="space-y-2 rounded-lg border border-line bg-white p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold uppercase tracking-wide text-muted">Reports</h3>
          <Button size="sm" disabled={busy || dirty.size > 0 || !d.data.results.length} onClick={() => void run(() => api<{ reports: unknown[] }>(`/api/admin/performance/sessions/${id}/reports`, { body: {} }), (r) => `Built ${r.reports.length} report${r.reports.length === 1 ? '' : 's'}`)}>
            {d.data.reports.length ? 'Rebuild all reports' : 'Build reports'}
          </Button>
        </div>
        {dirty.size > 0 && <p className="text-xs text-warn">Save your results first.</p>}
        {d.data.reports.length === 0 ? <p className="text-sm text-muted">Reports rate each athlete against research norms (where one fits their age, sex and the test), show progress since their last session, suggest a program and match programs to buy.</p> : (
          <ul className="divide-y divide-line text-sm">
            {athletes.map((a) => { const r = reportFor(a.customer_id); if (!r) return null; const ev = (r as unknown as { evaluation?: { profile?: Partial<Record<DomainKey, number>> } }).evaluation; return (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span className="space-y-1"><b>{a.full_name}</b> <ReportBadges r={r} /><span className="block"><ProfileChips p={ev?.profile} /></span></span>
                <Button size="sm" variant="secondary" onClick={() => setOpenReport(r.id)}>Open</Button>
              </li>
            ); })}
          </ul>
        )}
      </section>

      {canDelete && <Button size="sm" variant="danger" disabled={busy} onClick={() => { if (window.confirm('Delete this session, every result in it and its reports? Links already sent will stop working. This cannot be undone.')) void run(async () => { await api(`/api/admin/performance/sessions/${id}`, { method: 'DELETE' }); await onDeleted(); }, 'Deleted'); }}>Delete session</Button>}

      <Drawer wide open={!!openReport} onClose={() => { setOpenReport(null); void d.reload(); }} title={d.data.reports.find((r) => r.id === openReport)?.athlete_name ?? 'Report'}>
        {openReport && <ReportDetail id={openReport} onToast={onToast} />}
      </Drawer>
    </div>
  );
}

function ReportBadges({ r }: { r: ReportRow }) {
  return (
    <span className="inline-flex flex-wrap gap-1 align-middle">
      {r.program_shared_at && <Badge tone="green">Program shared</Badge>}
      {r.purchase_clicked_at ? <Badge tone="green">Went to pay</Badge> : r.opted_in_at ? <Badge tone="green">{r.opt_in_choice === 'book' ? 'Booking' : 'Started program'}</Badge> : null}
      {r.viewed_at ? <Badge tone="sky">Viewed</Badge> : r.emailed_at ? <Badge tone="blue">Emailed</Badge> : null}
      {r.link && r.link_expired && <Badge tone="amber">Link expired</Badge>}
    </span>
  );
}

function ReportDetail({ id, onToast }: { id: string; onToast: (m: string, tone?: 'ok' | 'err') => void }) {
  const d = useApi<ReportDetailT>(`/api/admin/performance/reports/${id}`);
  const [busy, setBusy] = useState(false);
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const [offers, setOffers] = useState<Set<string>>(new Set());
  const [emailProgram, setEmailProgram] = useState(true);
  const r = d.data?.report;
  useEffect(() => {
    if (!r) return;
    setChosen(new Set((r.program_shared ?? r.program).flatMap((w) => w.items.map((i) => i.id))));
    setOffers(new Set(r.offer_service_ids));
  }, [r?.id, r?.program_shared_at, r?.offer_service_ids?.join()]); // eslint-disable-line react-hooks/exhaustive-deps
  async function run<T>(fn: () => Promise<T>, msg: string | ((x: T) => string)) {
    setBusy(true);
    try { const x = await fn(); await d.reload(); onToast(typeof msg === 'function' ? msg(x) : msg); } catch (e) { onToast(e instanceof Error ? e.message : String(e), 'err'); } finally { setBusy(false); }
  }
  if (d.error) return <ErrorNote message={d.error} />;
  if (!d.data || !r) return <Loading />;
  const { evaluation: ev, narrative: nr, services } = d.data;
  const toggle = (set: Set<string>, setter: (s: Set<string>) => void, k: string) => { const n = new Set(set); n.has(k) ? n.delete(k) : n.add(k); setter(n); };
  const bought = services.find((s) => s.id === r.purchase_service_id);

  return (
    <div className="space-y-5">
      <ReportBadges r={r} />
      <div className="rounded-lg border border-line bg-white p-3">
        <p className="font-semibold">{nr.headline}</p>
        <p className="mt-1 text-sm text-muted">{nr.summary}</p>
        <p className="mt-2 text-[11px] uppercase tracking-wide text-muted">{nr.source === 'ai' ? 'Written by AI from the ratings below' : 'Written from the ratings below'}</p>
      </div>
      <KV items={[['Email', r.athlete_email ?? '–'], ['Emailed', fmtDate(r.emailed_at)], ['Viewed', fmtDate(r.viewed_at)], ['Program shared', r.program_shared_at ? fmtDate(r.program_shared_at) : 'Not yet'], ['Purchase', bought ? `Went to pay for ${bought.name} · ${fmtDate(r.purchase_clicked_at)}` : '–']]} />
      <div className="flex flex-wrap gap-2">
        {r.link && !r.link_expired && <a href={r.link} target="_blank" rel="noopener" className="inline-flex items-center rounded-lg bg-royal px-3 py-2 text-sm font-semibold text-white">Open report ↗</a>}
        {r.athlete_email && <Button size="sm" variant="secondary" disabled={busy} onClick={() => run(() => api<{ email: string }>(`/api/admin/performance/reports/${id}/send`, { body: { send_email: true } }), (x) => emailToast(x.email, r.athlete_email))}>{r.emailed_at ? 'Email a fresh link' : 'Email the report'}</Button>}
        <Button size="sm" variant="secondary" disabled={busy} onClick={() => run(async () => { const x = await api<{ link: string }>(`/api/admin/performance/reports/${id}/send`, { body: { send_email: false } }); await navigator.clipboard.writeText(x.link).catch(() => {}); return x; }, 'New 30-day link copied')}>Copy a fresh link</Button>
      </div>

      {ev.domains.map((dm) => (
        <section key={dm.domain} className="rounded-lg border border-line bg-white p-3">
          <div className="mb-2 flex items-center justify-between gap-2"><b>{dm.name}</b>{dm.score != null ? <Badge tone={BAND_TONE[dm.band]}>{dm.score} · {dm.band}</Badge> : <Badge>Tracked vs own results</Badge>}</div>
          <ul className="space-y-1.5 text-sm">
            {dm.findings.map((f) => <li key={f.key} className="flex items-start justify-between gap-2"><span><b>{f.label}</b>: {f.value}<span className="block text-xs text-muted">{f.target} · {f.basis === 'research' ? 'research norm' : 'ASPARC target'}{f.progress ? ` · ${f.progress}` : ''}</span></span><Badge tone={STATUS_TONE[f.status]}>{f.status === 'work' ? 'work on' : f.status}</Badge></li>)}
            {dm.results.map((x) => <li key={x.label}><b>{x.label}</b>: {x.value}{x.note ? <span className="block text-xs text-muted">{x.note}</span> : null}</li>)}
          </ul>
        </section>
      ))}

      <section className="space-y-2 rounded-lg border border-line bg-white p-3">
        <h3 className="text-sm font-semibold uppercase tracking-wide text-muted">Programs to buy on the report</h3>
        {services.length === 0 ? <p className="text-sm text-muted">No services are available to buy online. Add a payment link and approve the price in Pricing &amp; Services.</p> : (
          <>
            <p className="text-xs text-muted">Suggested from the weakest areas. Only available services with an approved price and a payment link can be offered.</p>
            <ul className="space-y-1">
              {services.map((s) => <li key={s.id}><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={offers.has(s.id)} onChange={() => toggle(offers, setOffers, s.id)} /><span>{s.name} <span className="text-muted">{fmtMoney(s.price_cents)}{s.price_unit ? ` ${s.price_unit}` : ''}</span></span></label></li>)}
            </ul>
            <Button size="sm" disabled={busy || [...offers].sort().join() === [...r.offer_service_ids].sort().join()} onClick={() => run(() => api(`/api/admin/performance/reports/${id}`, { method: 'PATCH', body: { offer_service_ids: [...offers] } }), 'Programs on the report updated')}>Save programs</Button>
          </>
        )}
      </section>

      <section className="space-y-2 rounded-lg border border-line bg-white p-3">
        <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-sm font-semibold uppercase tracking-wide text-muted">Training program (staff only until shared)</h3>{r.program_shared_at && <Badge tone="green">Athlete can see it</Badge>}</div>
        {r.program.length === 0 ? <p className="text-sm text-muted">No program suggested.</p> : (
          <>
            {r.program.map((w) => (
              <div key={w.weeks}>
                <p className="mt-2 text-sm font-semibold">{w.weeks} <span className="font-normal text-muted">· {w.focus}</span></p>
                <ul className="mt-1 space-y-1">
                  {w.items.map((i) => <li key={w.weeks + i.id}><label className="flex cursor-pointer items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={chosen.has(i.id)} onChange={() => toggle(chosen, setChosen, i.id)} /><span><b>{i.name}</b> <span className="text-royal">{i.dose}</span><span className="block text-xs text-muted">{i.cue}</span></span></label></li>)}
                </ul>
              </div>
            ))}
            {r.athlete_email && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={emailProgram} onChange={(e) => setEmailProgram(e.target.checked)} /> Email {r.athlete_name.split(' ')[0]} when I share it</label>}
            <div className="flex flex-wrap gap-2">
              <Button size="sm" disabled={busy || !chosen.size} onClick={() => run(() => api<{ email: string }>(`/api/admin/performance/reports/${id}/program`, { body: { items: [...chosen], send_email: emailProgram && !!r.athlete_email } }), (x) => `${r.program_shared_at ? 'Program updated' : 'Program shared'}${emailProgram && r.athlete_email ? `. ${emailToast(x.email, r.athlete_email)}` : ''}`)}>{r.program_shared_at ? 'Update shared program' : `Share ${chosen.size} exercise${chosen.size === 1 ? '' : 's'}`}</Button>
              {r.program_shared_at && <Button size="sm" variant="secondary" disabled={busy} onClick={() => run(() => api(`/api/admin/performance/reports/${id}/program`, { body: { items: null } }), 'Program hidden from the athlete')}>Stop sharing</Button>}
            </div>
          </>
        )}
      </section>
    </div>
  );
}

// ------------------------------------------------------------------ athletes and teams
function AthletesTab({ teams, athletes, canDelete, onChanged, onError }: { teams: Team[]; athletes: Athlete[]; canDelete: boolean; onChanged: (m: string) => Promise<void>; onError: (m: string) => void }) {
  const [edit, setEdit] = useState<Athlete | 'new' | null>(null);
  const [teamName, setTeamName] = useState('');
  const [busy, setBusy] = useState(false);
  async function run(fn: () => Promise<unknown>, msg: string) {
    setBusy(true);
    try { await fn(); await onChanged(msg); } catch (e) { onError(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  }
  const cols: Column<Athlete>[] = [
    { key: 'name', header: 'Athlete', render: (a) => <span className="font-medium">{a.full_name}</span>, sortValue: (a) => a.full_name.toLowerCase() },
    { key: 'team', header: 'Team', render: (a) => a.team_name ?? '–', sortValue: (a) => a.team_name ?? '' },
    { key: 'age', header: 'Age · sex', render: (a) => <span className={a.age == null || !a.sex ? 'text-warn' : ''}>{a.age ?? '?'} · {a.sex ?? '?'}</span> },
    { key: 'pos', header: 'Position', render: (a) => a.position ?? '–' },
    { key: 'status', header: 'Status', render: (a) => <Badge tone={a.status === 'active' ? 'green' : a.status === 'injured' ? 'amber' : 'neutral'}>{a.status}</Badge> },
  ];
  return (
    <div className="space-y-6">
      <Panel title="Teams">
        <ul className="divide-y divide-line text-sm">
          {teams.map((t) => (
            <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span><b>{t.name}</b> <span className="text-muted">{[t.age_group, t.season, `${t.athletes} athletes`].filter(Boolean).join(' · ')}</span></span>
              <span className="flex flex-wrap items-center gap-2">
                {t.signup_open && t.signup_link ? (
                  <>
                    <Button size="sm" variant="secondary" onClick={() => void navigator.clipboard.writeText(t.signup_link!).then(() => onChanged('Sign-up link copied'))}>Copy sign-up link</Button>
                    <Button size="sm" variant="ghost" disabled={busy} onClick={() => run(() => api(`/api/admin/performance/teams/${t.id}`, { method: 'PATCH', body: { new_link: true } }), 'New link made: the old one no longer works')}>New link</Button>
                    <Button size="sm" variant="ghost" disabled={busy} onClick={() => run(() => api(`/api/admin/performance/teams/${t.id}`, { method: 'PATCH', body: { signup_open: false } }), 'Sign-up link closed')}>Close link</Button>
                  </>
                ) : <Button size="sm" variant="secondary" disabled={busy} onClick={() => run(() => api(`/api/admin/performance/teams/${t.id}`, { method: 'PATCH', body: { signup_open: true } }), 'Sign-up link open: copy it to share')}>Open a sign-up link</Button>}
                {canDelete && <Button size="sm" variant="ghost" disabled={busy} onClick={() => { if (window.confirm(`Delete ${t.name}? Its athletes stay, without a team.`)) void run(() => api(`/api/admin/performance/teams/${t.id}`, { method: 'DELETE' }), 'Team deleted'); }}>Delete</Button>}
              </span>
            </li>
          ))}
        </ul>
        <div className="mt-3 flex gap-2"><input className="field" placeholder="New team name, e.g. U16 Boys" aria-label="New team name" value={teamName} onChange={(e) => setTeamName(e.target.value)} /><Button disabled={busy || teamName.trim().length < 2} onClick={() => run(() => api('/api/admin/performance/teams', { body: { name: teamName } }), 'Team added').then(() => setTeamName(''))}>Add team</Button></div>
        <p className="mt-2 text-xs text-muted">A sign-up link lets athletes (or a parent, for under-18s) add their own details and join the team. Close it when the squad is complete.</p>
      </Panel>
      <Panel title="Athletes" pad={false} actions={<Button size="sm" onClick={() => setEdit('new')}>Add athlete</Button>}>
        <DataTable rows={athletes} columns={cols} search={(a) => `${a.full_name} ${a.email ?? ''} ${a.team_name ?? ''} ${a.position ?? ''}`} onRowClick={(a) => setEdit(a)} initialSort={{ key: 'name', dir: 'asc' }} empty={<div className="p-6 text-sm text-muted">No athletes yet.</div>} />
      </Panel>
      <Drawer open={!!edit} onClose={() => setEdit(null)} title={edit === 'new' ? 'Add an athlete' : edit?.full_name ?? ''}>
        {edit && <AthleteForm athlete={edit === 'new' ? null : edit} teams={teams} onSaved={async (m) => { setEdit(null); await onChanged(m); }} onError={onError} />}
      </Drawer>
    </div>
  );
}

function AthleteForm({ athlete, teams, onSaved, onError }: { athlete: Athlete | null; teams: Team[]; onSaved: (m: string) => Promise<void>; onError: (m: string) => void }) {
  const [f, setF] = useState({ team_id: athlete?.team_id ?? '', sex: athlete?.sex ?? '', position: athlete?.position ?? '', dominant_leg: athlete?.dominant_leg ?? '', status: athlete?.status ?? 'active' });
  const [mode, setMode] = useState<'find' | 'new'>('find');
  const [q, setQ] = useState('');
  const [found, setFound] = useState<{ id: string; full_name: string; email: string | null }[]>([]);
  const [pick, setPick] = useState<{ id: string; full_name: string } | null>(null);
  const [c, setC] = useState({ full_name: '', email: '', phone: '', date_of_birth: '' });
  const [busy, setBusy] = useState(false);
  async function search(v: string) {
    setQ(v);
    if (v.trim().length < 2) return setFound([]);
    try { setFound((await api<{ clients: { id: string; full_name: string; email: string | null }[] }>(`/api/admin/clients?q=${encodeURIComponent(v)}&limit=8`)).clients); } catch { setFound([]); }
  }
  const profile = { team_id: f.team_id || null, sex: (f.sex || null) as 'M' | 'F' | null, position: f.position || null, dominant_leg: f.dominant_leg || null, status: f.status };
  async function save() {
    setBusy(true);
    try {
      if (athlete) await api(`/api/admin/performance/athletes/${athlete.customer_id}`, { method: 'PATCH', body: profile });
      else await api('/api/admin/performance/athletes', { body: mode === 'find' ? { customer_id: pick?.id, ...profile } : { client: { full_name: c.full_name, email: c.email || null, phone: c.phone || null, date_of_birth: c.date_of_birth || null }, ...profile } });
      await onSaved(athlete ? 'Athlete updated' : 'Athlete added');
    } catch (e) { onError(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  }
  return (
    <div className="space-y-4">
      {!athlete && (
        <div className="space-y-2">
          <div className="flex gap-2"><Button size="sm" variant={mode === 'find' ? 'primary' : 'secondary'} onClick={() => setMode('find')}>Existing client</Button><Button size="sm" variant={mode === 'new' ? 'primary' : 'secondary'} onClick={() => setMode('new')}>New client</Button></div>
          {mode === 'find' ? (
            <>
              <input className="field" placeholder="Search clients by name or email" aria-label="Search clients" value={pick ? pick.full_name : q} onChange={(e) => { setPick(null); void search(e.target.value); }} />
              {!pick && found.length > 0 && <ul className="divide-y divide-line rounded-lg border border-line text-sm">{found.map((x) => <li key={x.id}><button type="button" className="w-full px-3 py-2 text-left hover:bg-mist" onClick={() => setPick(x)}>{x.full_name} <span className="text-muted">{x.email ?? ''}</span></button></li>)}</ul>}
            </>
          ) : (
            <div className="grid gap-2 sm:grid-cols-2">
              <input className="field" placeholder="Full name" aria-label="Full name" value={c.full_name} onChange={(e) => setC({ ...c, full_name: e.target.value })} />
              <input className="field" type="date" aria-label="Date of birth" value={c.date_of_birth} onChange={(e) => setC({ ...c, date_of_birth: e.target.value })} />
              <input className="field" placeholder="Email" aria-label="Email" value={c.email} onChange={(e) => setC({ ...c, email: e.target.value })} />
              <input className="field" placeholder="Mobile" aria-label="Mobile" value={c.phone} onChange={(e) => setC({ ...c, phone: e.target.value })} />
            </div>
          )}
        </div>
      )}
      {athlete && <KV items={[['Email', athlete.email ?? '–'], ['Date of birth', athlete.date_of_birth ?? <span key="d" className="text-warn">Missing: add it on the client profile</span>]]} />}
      <div className="grid gap-3 sm:grid-cols-2">
        <div><label className="field-label" htmlFor="pa-team">Team</label><select id="pa-team" className="field" value={f.team_id} onChange={(e) => setF({ ...f, team_id: e.target.value })}><option value="">No team</option>{teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></div>
        <div><label className="field-label" htmlFor="pa-sex">Sex (for norms)</label><select id="pa-sex" className="field" value={f.sex} onChange={(e) => setF({ ...f, sex: e.target.value })}><option value="">Not recorded</option><option value="M">Male</option><option value="F">Female</option></select></div>
        <div><label className="field-label" htmlFor="pa-pos">Position</label><input id="pa-pos" className="field" value={f.position} onChange={(e) => setF({ ...f, position: e.target.value })} /></div>
        <div><label className="field-label" htmlFor="pa-leg">Kicking leg</label><select id="pa-leg" className="field" value={f.dominant_leg} onChange={(e) => setF({ ...f, dominant_leg: e.target.value })}><option value="">–</option><option value="right">Right</option><option value="left">Left</option><option value="both">Both</option></select></div>
        <div><label className="field-label" htmlFor="pa-status">Status</label><select id="pa-status" className="field" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}><option value="active">Active</option><option value="injured">Injured</option><option value="inactive">Inactive</option></select></div>
      </div>
      <Button disabled={busy || (!athlete && (mode === 'find' ? !pick : c.full_name.trim().length < 2))} onClick={save}>{athlete ? 'Save' : 'Add athlete'}</Button>
      {athlete && <a href={`/admin/clients?id=${athlete.customer_id}`} className="block text-sm font-semibold text-royal hover:underline">Open the client profile</a>}
      {athlete && <ClientPerformancePanel customerId={athlete.customer_id} />}
    </div>
  );
}


// ------------------------------------------------------------------ library: built-in tests, tests staff build, evidence
const normLabel = (n: TestDef['norms'][number]) => (n.kind === 'percentile' ? (n.basis === 'coaching' ? 'ASPARC percentile table' : 'Percentiles') : n.basis === 'research' ? 'Normal range' : 'ASPARC target');

function LibraryTab({ custom, canDelete, onChanged, onError }: { custom: CustomRow[]; canDelete: boolean; onChanged: (m: string) => Promise<void>; onError: (m: string) => void }) {
  const cat = useCat();
  const [open, setOpen] = useState<string | null>(null);
  const [edit, setEdit] = useState<CustomRow | 'new' | { copy: Copy } | null>(null);
  const duplicate = (c: Copy) => { setOpen(null); setEdit({ copy: c }); };
  const [busy, setBusy] = useState(false);
  const t = open ? cat.test[open] : null;
  const customRefs = custom.flatMap((c) => [...(c.norms as NormIn[]).map((n) => n.source), (c.noise as { source?: string | null }).source]).filter((x): x is string => !!x);
  async function run(fn: () => Promise<unknown>, msg: string) {
    setBusy(true);
    try { await fn(); await onChanged(msg); } catch (e) { onError(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  }
  return (
    <div className="space-y-6">
      <Notice>Built-in tests are rated against a published norm for a matching population and protocol, or a stated ASPARC coaching standard informed by the cited research. Where no norm fits the athlete’s age, sex and the test method, the result is tracked against their own previous results, and a change only counts when it is bigger than the test’s measurement noise. Built-in norms are part of the code, so they can’t be edited by accident.</Notice>

      <Panel title="Your tests" actions={<Button size="sm" onClick={() => setEdit('new')}>Build a test</Button>}>
        {custom.length === 0 ? (
          <p className="text-sm text-muted">Build any test you run: choose the unit, whether higher or lower is better, a plausible range, left and right sides, the protocol, the smallest real change, and benchmarks with their source. It then appears in the test picker, the results grid, reports and athletes’ profiles like a built-in test.</p>
        ) : (
          <ul className="divide-y divide-line text-sm">
            {custom.map((c) => {
              const norms = c.norms as NormIn[];
              return (
                <li key={c.id} className="flex flex-wrap items-start justify-between gap-2 py-2">
                  <span className="min-w-0 flex-1">
                    <b>{c.name}</b> <span className="text-muted">{c.unit} · {DOMAIN_NAME[c.domain]} · {c.higher ? 'higher' : 'lower'} is better{c.bilateral ? ' · left & right' : ''}</span>
                    <span className="mt-1 flex flex-wrap gap-1">
                      {c.status === 'archived' && <Badge tone="neutral">Archived</Badge>}
                      {c.in_use && <Badge tone="blue">Has results</Badge>}
                      {norms.length === 0 ? <Badge>Own progress only</Badge> : norms.map((n, i) => <Badge key={i} tone={n.basis === 'research' ? 'green' : 'amber'}>{n.basis === 'research' ? 'Research' : 'ASPARC target'}{n.sex !== 'any' ? ` · ${n.sex}` : ''}</Badge>)}
                    </span>
                  </span>
                  <span className="flex flex-wrap gap-1">
                    <Button size="sm" variant="ghost" onClick={() => setOpen(customKeyOf(c))}>View</Button>
                    <Button size="sm" variant="secondary" onClick={() => setEdit(c)}>Edit</Button>
                    <Button size="sm" variant="ghost" onClick={() => duplicate(copyFromRow(c))}>Duplicate</Button>
                    <Button size="sm" variant="ghost" disabled={busy} onClick={() => run(() => api(`/api/admin/performance/tests/${c.id}`, { method: 'PATCH', body: { status: c.status === 'archived' ? 'active' : 'archived' } }), c.status === 'archived' ? 'Test restored' : 'Test archived: hidden from new sessions, results kept')}>{c.status === 'archived' ? 'Restore' : 'Archive'}</Button>
                    {canDelete && !c.in_use && <Button size="sm" variant="ghost" disabled={busy} onClick={() => { if (window.confirm(`Delete ${c.name}? It has no results yet. This cannot be undone.`)) void run(() => api(`/api/admin/performance/tests/${c.id}`, { method: 'DELETE' }), 'Test deleted'); }}>Delete</Button>}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </Panel>

      {DOMAINS.map((d) => {
        const ts = cat.visible.filter((x) => x.domain === d.key);
        if (!ts.length) return null;
        return (
          <Panel key={d.key} title={d.name}>
            <ul className="divide-y divide-line text-sm">
              {ts.map((x) => (
                <li key={x.key} className="flex flex-wrap items-start justify-between gap-2 py-2">
                  <span className="min-w-0 flex-1"><b>{x.name}</b> <span className="text-muted">{x.unit}</span>{x.custom && <Badge tone="sky" className="ml-1">Your test</Badge>}
                    <span className="block text-xs text-muted">{x.norms.length ? x.norms.map((n) => `${normLabel(n)}: ${n.population}`).join(' · ') : x.custom ? 'No benchmark: tracked against the athlete’s own results' : 'No matching published norm: tracked against the athlete’s own results'}</span>
                  </span>
                  <span className="flex gap-1">
                    <Button size="sm" variant="ghost" onClick={() => setOpen(x.key)}>Protocol</Button>
                    {!NOT_COPYABLE.has(x.key) && <Button size="sm" variant="ghost" onClick={() => { const row = x.custom ? custom.find((c) => x.key === c.key || x.key === `${c.key}_left` || x.key === `${c.key}_right`) : null; duplicate(row ? copyFromRow(row) : copyFromDef(x, cat.refs)); }}>Duplicate</Button>}
                  </span>
                </li>
              ))}
            </ul>
          </Panel>
        );
      })}
      <Panel title="References">
        <ol className="list-decimal space-y-1 pl-5 text-xs text-muted">
          {Object.values(REFS).map((r) => <li key={r}>{r}</li>)}
          {[...new Set(customRefs)].map((r) => <li key={r}>{r} <span className="text-royal">(source added for your tests)</span></li>)}
        </ol>
      </Panel>
      <Drawer open={!!t} onClose={() => setOpen(null)} title={t?.name ?? ''}>
        {t && (
          <div className="space-y-4 text-sm">
            <p>{t.why}{t.whyRef ? <span className="text-muted"> ({(cat.refs[t.whyRef] ?? '').split('.')[0]})</span> : null}</p>
            <KV items={[['Better is', t.higher ? 'Higher' : 'Lower'], ['Plausible range', `${t.min}–${t.max} ${t.unit}`], ['Equipment', t.protocol.equipment], ['Set-up', t.protocol.setup], ['Procedure', t.protocol.procedure], ['Scoring', t.protocol.scoring], ['Common errors', t.protocol.errors], ['Safety', t.protocol.safety], ['Real change', `${t.noise.abs != null ? `more than ${t.noise.abs}${t.unit === '°' ? '°' : ` ${t.unit}`}` : `more than ${t.noise.pct}%`} (${t.noise.basis === 'research' ? `published measurement error: ${cat.refs[t.noise.ref] ?? ''}` : 'ASPARC standard'})`]]} />
            {t.norms.map((n, i) => <p key={i} className="text-xs text-muted"><b>{normLabel(n)}</b> · {n.population}{n.kind === 'cut' ? ` · ${n.target}` : ''} · {cat.refs[n.ref]}</p>)}
            <p className="text-xs text-muted">Domain: {DOMAIN_NAME[t.domain]}</p>
            {!NOT_COPYABLE.has(t.key) && <Button size="sm" variant="secondary" onClick={() => { const row = t.custom ? custom.find((c) => t.key === c.key || t.key === `${c.key}_left` || t.key === `${c.key}_right`) : null; duplicate(row ? copyFromRow(row) : copyFromDef(t, cat.refs)); }}>Duplicate this test</Button>}
          </div>
        )}
      </Drawer>
      <Drawer wide open={!!edit} onClose={() => setEdit(null)} title={edit === 'new' ? 'Build a test' : edit && 'copy' in edit ? `Duplicate ${edit.copy.from}` : edit ? `Edit ${edit.name}` : ''}>
        {edit && <TestBuilder key={edit === 'new' ? 'new' : 'copy' in edit ? `copy-${edit.copy.from}` : edit.id} row={edit === 'new' || 'copy' in edit ? null : edit} copy={edit !== 'new' && 'copy' in edit ? edit.copy : undefined} onSaved={async (m) => { setEdit(null); await onChanged(m); }} onError={onError} />}
      </Drawer>
    </div>
  );
}
const customKeyOf = (c: Pick<PerfCustomTest, 'key' | 'bilateral'>) => (c.bilateral ? `${c.key}_left` : c.key);

// ------------------------------------------------------------------ test builder
type Pcts = { age: string; p10: string; p25: string; p50: string; p75: string; p90: string };
interface NormForm { kind: 'cut' | 'percentile'; basis: 'research' | 'coaching'; source: string; population: string; sex: 'any' | 'M' | 'F'; min_age: string; max_age: string; good: string; fair: string; rows: Pcts[] }
interface BuilderForm {
  name: string; short: string; domain: DomainKey; unit: string; higher: boolean; dp: string; min_value: string; max_value: string; trials: 'best' | 'none'; bilateral: boolean;
  noise_type: 'abs' | 'pct'; noise_value: string; noise_source: string; norms: NormForm[];
  protocol: TestDef['protocol']; why: string; exercises: string[];
}
const str = (x: number | null | undefined) => (x == null ? '' : String(x));
const blankRow = (): Pcts => ({ age: '', p10: '', p25: '', p50: '', p75: '', p90: '' });
const blankNorm = (kind: NormForm['kind']): NormForm => ({ kind, basis: 'coaching', source: '', population: '', sex: 'any', min_age: '', max_age: '', good: '', fair: '', rows: [blankRow()] });
const PROTOCOL_FIELDS: [keyof TestDef['protocol'], string, string][] = [
  ['equipment', 'Equipment', 'e.g. Tape measure, cones 5 m apart'],
  ['setup', 'Set-up', 'Warm-up, start position, footwear, surface'],
  ['procedure', 'Procedure', 'Exactly what the athlete does, and how many trials'],
  ['scoring', 'Scoring', 'What is recorded, to what precision'],
  ['errors', 'Common errors', 'What invalidates a trial'],
  ['safety', 'Safety', 'Stop rules and who should not do it'],
];

function fromRow(r: PerfCustomTest | null): BuilderForm {
  if (!r) return { name: '', short: '', domain: 'power', unit: '', higher: true, dp: '1', min_value: '', max_value: '', trials: 'best', bilateral: false, noise_type: 'pct', noise_value: '5', noise_source: '', norms: [], protocol: { equipment: '', setup: '', procedure: '', scoring: '', errors: '', safety: '' }, why: '', exercises: [] };
  const noise = r.noise as { type: 'abs' | 'pct'; value: number; source?: string | null };
  const p = r.protocol as Partial<TestDef['protocol']>;
  return {
    name: r.name, short: r.short, domain: r.domain, unit: r.unit, higher: r.higher, dp: String(r.dp), min_value: str(r.min_value), max_value: str(r.max_value), trials: r.trials, bilateral: r.bilateral,
    noise_type: noise.type ?? 'pct', noise_value: str(noise.value), noise_source: noise.source ?? '',
    norms: (r.norms as NormIn[]).map((n) => n.kind === 'cut'
      ? { ...blankNorm('cut'), basis: n.basis, source: n.source ?? '', population: n.population ?? '', sex: n.sex, min_age: str(n.min_age), max_age: str(n.max_age), good: str(n.good), fair: str(n.fair) }
      : { ...blankNorm('percentile'), basis: n.basis, source: n.source ?? '', population: n.population ?? '', sex: n.sex, rows: n.rows.map((x) => ({ age: str(x.age), p10: str(x.p10), p25: str(x.p25), p50: str(x.p50), p75: str(x.p75), p90: str(x.p90) })) }),
    protocol: { equipment: p.equipment ?? '', setup: p.setup ?? '', procedure: p.procedure ?? '', scoring: p.scoring ?? '', errors: p.errors ?? '', safety: p.safety ?? '' },
    why: r.why ?? '', exercises: r.exercises ?? [],
  };
}

/** A test to start the builder from: the original's settings, under a new name. */
interface Copy { form: BuilderForm; from: string; benchmarks: 'none' | 'copied' | 'dropped' }
/** Tests whose results are worked out by special calculators (RAST power, load–velocity 1RM) can't be copied. */
const NOT_COPYABLE = new Set(['rast', 'squat_lv']);
const unsided = (x: string) => x.replace(/ \((left|right)\)$/i, '').replace(/ [LR]$/, '');

function copyFromRow(r: PerfCustomTest): Copy {
  const form = fromRow(r);
  return { form: { ...form, name: `${r.name} (copy)`.slice(0, 80) }, from: r.name, benchmarks: form.norms.length ? 'copied' : 'none' };
}
function copyFromDef(t: TestDef, refs: Record<string, string>): Copy {
  const name = t.side ? unsided(t.name) : t.name;
  return {
    from: name,
    benchmarks: t.norms.length ? 'dropped' : 'none',
    form: {
      name: `${name} (copy)`.slice(0, 80), short: (t.side ? unsided(t.short) : t.short).slice(0, 16), domain: t.domain, unit: t.unit.slice(0, 12), higher: t.higher, dp: String(t.dp),
      min_value: String(t.min), max_value: String(t.max), trials: t.trials, bilateral: !!t.side,
      noise_type: t.noise.abs != null ? 'abs' : 'pct', noise_value: String(t.noise.abs ?? t.noise.pct ?? 5), noise_source: t.noise.basis === 'research' ? (refs[t.noise.ref] ?? '').slice(0, 400) : '',
      norms: [],
      protocol: { ...t.protocol }, why: t.why.slice(0, 400), exercises: t.exercises.filter((e) => EXERCISES[e]).slice(0, 8),
    },
  };
}

/** The form as the API reads it. Blank numbers become NaN (so validation names them) or null where optional. */
function toInput(f: BuilderForm) {
  const req = (x: string) => (x.trim() === '' ? NaN : Number(x));
  const opt = (x: string) => (x.trim() === '' ? null : Number(x));
  return {
    name: f.name, short: f.short, domain: f.domain, unit: f.unit, higher: f.higher, dp: req(f.dp), min_value: req(f.min_value), max_value: req(f.max_value), trials: f.trials, bilateral: f.bilateral,
    noise: { type: f.noise_type, value: req(f.noise_value), source: f.noise_source || null },
    norms: f.norms.map((n) => n.kind === 'cut'
      ? { kind: 'cut' as const, basis: n.basis, source: n.source || null, population: n.population || null, sex: n.sex, min_age: opt(n.min_age), max_age: opt(n.max_age), good: req(n.good), fair: req(n.fair) }
      : { kind: 'percentile' as const, basis: n.basis, source: n.source || null, population: n.population || null, sex: n.sex, rows: n.rows.filter((r) => r.age.trim() !== '').map((r) => ({ age: req(r.age), p10: opt(r.p10), p25: opt(r.p25), p50: req(r.p50), p75: opt(r.p75), p90: opt(r.p90) })) }),
    protocol: f.protocol, why: f.why || null, exercises: f.exercises,
  };
}

const FIELD_NAMES: Record<string, string> = { name: 'Name', short: 'Short label', unit: 'Unit', dp: 'Decimals', min_value: 'Lowest plausible value', max_value: 'Highest plausible value', value: 'Smallest real change', source: 'Source', population: 'Who it describes', good: '“Good” value', fair: '“Fair” value', max_age: 'Maximum age', min_age: 'Minimum age', age: 'Age', p50: '50th percentile' };
function issueText(path: (string | number)[], message: string) {
  const at = path[0] === 'norms' ? `Benchmark ${Number(path[1]) + 1}${path[2] === 'rows' ? `, row ${Number(path[3]) + 1}` : ''}: ` : path[0] === 'noise' ? 'Smallest real change: ' : '';
  const field = FIELD_NAMES[String(path[path.length - 1])];
  const generic = /^(Expected number|Required|Invalid|Number must)/.test(message) || message.includes('received nan');
  return `${at}${generic && field ? `${field} is missing or not a number` : message}`;
}

function TestBuilder({ row, copy, onSaved, onError }: { row: CustomRow | null; copy?: Copy; onSaved: (m: string) => Promise<void>; onError: (m: string) => void }) {
  const [f, setF] = useState<BuilderForm>(() => copy?.form ?? fromRow(row));
  const [busy, setBusy] = useState(false);
  const [issues, setIssues] = useState<string[]>([]);
  const [tryIt, setTryIt] = useState({ value: '', age: '', sex: 'M' as 'M' | 'F' });
  const locked = !!row?.in_use;
  const parsed = useMemo(() => CustomTestInput.safeParse(toInput(f)), [f]);
  const set = <K extends keyof BuilderForm>(k: K, v: BuilderForm[K]) => setF((x) => ({ ...x, [k]: v }));
  const setNorm = (i: number, patch: Partial<NormForm>) => setF((x) => ({ ...x, norms: x.norms.map((n, j) => (j === i ? { ...n, ...patch } : n)) }));

  // Live preview: build the test as the server will and rate a sample value.
  const preview = useMemo(() => {
    if (!parsed.success) return null;
    const v = Number(tryIt.value), age = tryIt.age.trim() === '' ? null : Number(tryIt.age);
    if (tryIt.value.trim() === '' || !isFinite(v)) return null;
    const c = buildCatalog([{ ...parsed.data, key: 'x_preview', id: 'preview', status: 'active', created_by: null, created_at: '', updated_at: '', why: parsed.data.why, protocol: parsed.data.protocol, exercises: parsed.data.exercises } as unknown as PerfCustomTest]);
    const t = c.test[f.bilateral ? 'x_preview_left' : 'x_preview'];
    if (v < t.min || v > t.max) return { text: `Outside the plausible range (${t.min}–${t.max}): the results grid would reject it.`, tone: 'red' as const };
    const n = normFor(t, { sex: tryIt.sex, age });
    if (!n) return { text: 'No benchmark fits this athlete (age or sex): tracked against their own previous results.', tone: 'neutral' as const };
    if (n.kind === 'percentile' && age == null) return { text: 'Add an age to rate against a percentile table.', tone: 'neutral' as const };
    const r = n.kind === 'percentile' ? ratePercentile(t, n, age!, v) : rateCut(t, n, v);
    const label = r.status === 'good' ? 'Good' : r.status === 'fair' ? 'Fair' : 'Work on';
    return { text: `${label}${'where' in r ? ` (${r.where})` : ''} · ${r.target} · ${n.kind === 'percentile' ? (n.basis === 'coaching' ? 'ASPARC table' : 'research norm') : n.basis === 'research' ? 'research' : 'ASPARC target'}`, tone: (r.status === 'good' ? 'green' : r.status === 'fair' ? 'amber' : 'red') as 'green' | 'amber' | 'red' };
  }, [parsed, tryIt, f.bilateral]);

  async function save() {
    if (!parsed.success) { setIssues(parsed.error.issues.map((i) => issueText(i.path, i.message))); return; }
    setIssues([]);
    setBusy(true);
    try {
      if (row) await api(`/api/admin/performance/tests/${row.id}`, { method: 'PATCH', body: parsed.data });
      else await api('/api/admin/performance/tests', { body: parsed.data });
      await onSaved(row ? 'Test updated' : copy ? `${parsed.data.name} built from ${copy.from}: it’s now in the test picker` : 'Test built: it’s now in the test picker');
    } catch (e) {
      if (e instanceof ApiError && e.fields) setIssues(Object.entries(e.fields).map(([k, m]) => issueText(k.split('.').map((x) => (/^\d+$/.test(x) ? Number(x) : x)), m)));
      onError(e instanceof Error ? e.message : String(e));
    } finally { setBusy(false); }
  }

  const unit = f.unit || 'units';
  return (
    <div className="space-y-5 text-sm">
      {copy && (
        <Notice>
          A copy of <b>{copy.from}</b>. Rename it and change whatever is different (for example the protocol, the range, or left and right sides), then build it as a new test. The original isn’t changed.
          {copy.benchmarks === 'copied' && <> Its benchmarks were copied: check they still apply to the new test, and remove or replace any that don’t.</>}
          {copy.benchmarks === 'dropped' && <> Its published norms weren’t copied, because they only apply to the exact test and population they were measured on. Add a benchmark for the new test with its own source, or set an ASPARC target.</>}
        </Notice>
      )}
      <section className="space-y-3 rounded-lg border border-line bg-white p-4">
        <h3 className="font-semibold">1. The test</h3>
        <div className="grid gap-3 sm:grid-cols-2">
          <div><label className="field-label" htmlFor="tb-name">Name</label><input id="tb-name" className="field" placeholder="e.g. Single-leg hop for distance" value={f.name} onChange={(e) => set('name', e.target.value)} /></div>
          <div><label className="field-label" htmlFor="tb-short">Short label (results grid)</label><input id="tb-short" className="field" maxLength={16} placeholder="e.g. SL hop" value={f.short} onChange={(e) => set('short', e.target.value)} /></div>
          <div><label className="field-label" htmlFor="tb-domain">Quality it measures</label><select id="tb-domain" className="field" value={f.domain} onChange={(e) => set('domain', e.target.value as DomainKey)}>{DOMAINS.map((d) => <option key={d.key} value={d.key}>{d.name}</option>)}</select></div>
          <div><label className="field-label" htmlFor="tb-unit">Unit</label><input id="tb-unit" className="field" maxLength={12} placeholder="cm, s, kg, °, reps, W…" value={f.unit} disabled={locked} onChange={(e) => set('unit', e.target.value)} /></div>
          <div><label className="field-label" htmlFor="tb-dir">Better is</label><select id="tb-dir" className="field" value={f.higher ? 'h' : 'l'} disabled={locked} onChange={(e) => set('higher', e.target.value === 'h')}><option value="h">Higher (distance, height, reps, power)</option><option value="l">Lower (time, errors)</option></select></div>
          <div><label className="field-label" htmlFor="tb-dp">Decimal places</label><select id="tb-dp" className="field" value={f.dp} onChange={(e) => set('dp', e.target.value)}>{['0', '1', '2', '3'].map((x) => <option key={x}>{x}</option>)}</select></div>
          <div><label className="field-label" htmlFor="tb-min">Plausible range ({unit})</label><div className="flex items-center gap-2"><input id="tb-min" className="field" inputMode="decimal" placeholder="lowest" value={f.min_value} onChange={(e) => set('min_value', e.target.value)} /><span>to</span><input className="field" aria-label="Highest plausible value" inputMode="decimal" placeholder="highest" value={f.max_value} onChange={(e) => set('max_value', e.target.value)} /></div><p className="mt-1 text-xs text-muted">Typos outside this range are rejected in the results grid.</p></div>
          <div><label className="field-label" htmlFor="tb-trials">Several trials</label><select id="tb-trials" className="field" value={f.trials} onChange={(e) => set('trials', e.target.value as 'best' | 'none')}><option value="best">Keep the best trial</option><option value="none">One value only</option></select></div>
        </div>
        <label className="flex items-center gap-2"><input type="checkbox" checked={f.bilateral} disabled={locked} onChange={(e) => set('bilateral', e.target.checked)} /> Test left and right sides separately (adds a left–right comparison to reports)</label>
        {locked && <p className="text-xs text-warn">Results already use this test, so the unit, direction and left/right setting are locked. Archive it and build a new one to change those.</p>}
      </section>

      <section className="space-y-3 rounded-lg border border-line bg-white p-4">
        <h3 className="font-semibold">2. Protocol</h3>
        <p className="text-xs text-muted">Write it so any coach runs it the same way: standardised protocols are what make results comparable over time.</p>
        <div className="grid gap-3 sm:grid-cols-2">
          {PROTOCOL_FIELDS.map(([k, label, ph]) => <div key={k}><label className="field-label" htmlFor={`tb-${k}`}>{label}</label><textarea id={`tb-${k}`} rows={2} className="field" placeholder={ph} value={f.protocol[k]} onChange={(e) => set('protocol', { ...f.protocol, [k]: e.target.value })} /></div>)}
        </div>
        <div><label className="field-label" htmlFor="tb-why">Why it matters (the athlete sees this)</label><textarea id="tb-why" rows={2} maxLength={400} className="field" value={f.why} onChange={(e) => set('why', e.target.value)} /></div>
      </section>

      <section className="space-y-3 rounded-lg border border-line bg-white p-4">
        <h3 className="font-semibold">3. Smallest real change</h3>
        <p className="text-xs text-muted">A change smaller than this is treated as normal test-to-test noise, not progress. Use the test’s published measurement error (SEM, MDC or typical error) if there is one; otherwise it’s labelled an ASPARC standard.</p>
        <div className="grid gap-3 sm:grid-cols-[auto_1fr]">
          <div className="flex items-center gap-2"><input className="field !w-24" inputMode="decimal" aria-label="Smallest real change" value={f.noise_value} onChange={(e) => set('noise_value', e.target.value)} /><select className="field !w-auto" aria-label="Change measured in" value={f.noise_type} onChange={(e) => set('noise_type', e.target.value as 'abs' | 'pct')}><option value="pct">%</option><option value="abs">{unit}</option></select></div>
          <input className="field" aria-label="Source for the measurement error" placeholder="Source (optional), e.g. Author A, et al. Title. Journal 2020;12:1–9." value={f.noise_source} onChange={(e) => set('noise_source', e.target.value)} />
        </div>
      </section>

      <section className="space-y-3 rounded-lg border border-line bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-semibold">4. Benchmarks (optional)</h3>
          <span className="flex gap-2"><Button size="sm" variant="secondary" onClick={() => set('norms', [...f.norms, blankNorm('cut')])}>Add cut-offs</Button><Button size="sm" variant="secondary" onClick={() => set('norms', [...f.norms, blankNorm('percentile')])}>Add percentile table</Button></span>
        </div>
        <p className="text-xs text-muted">Each benchmark applies to the athletes it describes (sex and age); the first that fits is used. <b>Research</b> benchmarks need their source and population, and both are shown on reports. Without a source a benchmark is an <b>ASPARC target</b> and is labelled that way. With no benchmark, athletes are tracked against their own results.</p>
        {f.norms.map((n, i) => (
          <div key={i} className="space-y-3 rounded-lg border border-line p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <b>Benchmark {i + 1}: {n.kind === 'cut' ? 'cut-offs' : 'percentile table'}</b>
              <Button size="sm" variant="ghost" onClick={() => set('norms', f.norms.filter((_, j) => j !== i))}>Remove</Button>
            </div>
            <div className="flex flex-wrap gap-4">
              <label className="flex items-center gap-2"><input type="radio" checked={n.basis === 'research'} onChange={() => setNorm(i, { basis: 'research' })} /> Research (published)</label>
              <label className="flex items-center gap-2"><input type="radio" checked={n.basis === 'coaching'} onChange={() => setNorm(i, { basis: 'coaching' })} /> ASPARC target (coaching standard)</label>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <input className="field" aria-label="Source" placeholder={n.basis === 'research' ? 'Source (required): Author A, et al. Title. Journal Year;Vol:pages.' : 'Informed by (optional)'} value={n.source} onChange={(e) => setNorm(i, { source: e.target.value })} />
              <input className="field" aria-label="Who it describes" placeholder={n.basis === 'research' ? 'Who it describes (required), e.g. elite female netballers' : 'Who it’s for (optional)'} value={n.population} onChange={(e) => setNorm(i, { population: e.target.value })} />
              <select className="field" aria-label="Sex" value={n.sex} onChange={(e) => setNorm(i, { sex: e.target.value as NormForm['sex'] })}><option value="any">Any sex</option><option value="M">Male</option><option value="F">Female</option></select>
              {n.kind === 'cut' && <div className="flex items-center gap-2"><input className="field" inputMode="numeric" aria-label="Minimum age" placeholder="Min age" value={n.min_age} onChange={(e) => setNorm(i, { min_age: e.target.value })} /><span>to</span><input className="field" inputMode="numeric" aria-label="Maximum age" placeholder="Max age" value={n.max_age} onChange={(e) => setNorm(i, { max_age: e.target.value })} /></div>}
            </div>
            {n.kind === 'cut' ? (
              <div className="grid gap-3 sm:grid-cols-2">
                <div><label className="field-label">Good {f.higher ? 'at or above' : 'at or below'} ({unit})</label><input className="field" inputMode="decimal" value={n.good} onChange={(e) => setNorm(i, { good: e.target.value })} /></div>
                <div><label className="field-label">Fair {f.higher ? 'at or above' : 'at or below'} ({unit})</label><input className="field" inputMode="decimal" value={n.fair} onChange={(e) => setNorm(i, { fair: e.target.value })} /><p className="mt-1 text-xs text-muted">Beyond fair is rated “work on”.</p></div>
              </div>
            ) : (
              <div className="space-y-2">
                <p className="text-xs text-muted">One row per age (age at last birthday). The 50th and at least one other percentile are needed. At or above the 50th is good, 25th–50th fair, below that work on.</p>
                <div className="overflow-x-auto">
                  <table className="text-sm">
                    <thead className="text-left text-xs uppercase text-muted"><tr>{['Age', 'P10', 'P25', 'P50', 'P75', 'P90', ''].map((h) => <th key={h} className="px-1 py-1">{h}</th>)}</tr></thead>
                    <tbody>
                      {n.rows.map((r, j) => (
                        <tr key={j}>
                          {(['age', 'p10', 'p25', 'p50', 'p75', 'p90'] as const).map((k) => <td key={k} className="px-1 py-0.5"><input className="w-20 rounded border border-line px-2 py-1" inputMode="decimal" aria-label={`Row ${j + 1} ${k}`} value={r[k]} onChange={(e) => setNorm(i, { rows: n.rows.map((x, m) => (m === j ? { ...x, [k]: e.target.value } : x)) })} /></td>)}
                          <td><button type="button" className="px-2 text-muted hover:text-danger" aria-label="Remove row" onClick={() => setNorm(i, { rows: n.rows.filter((_, m) => m !== j) })}>×</button></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <Button size="sm" variant="ghost" onClick={() => setNorm(i, { rows: [...n.rows, blankRow()] })}>Add an age</Button>
              </div>
            )}
          </div>
        ))}
        <div className="rounded-lg bg-mist p-3">
          <p className="mb-2 font-semibold">Try a result</p>
          <div className="flex flex-wrap items-center gap-2">
            <input className="field !w-28" inputMode="decimal" placeholder={`Value (${unit})`} aria-label="Sample value" value={tryIt.value} onChange={(e) => setTryIt({ ...tryIt, value: e.target.value })} />
            <input className="field !w-24" inputMode="numeric" placeholder="Age" aria-label="Sample age" value={tryIt.age} onChange={(e) => setTryIt({ ...tryIt, age: e.target.value })} />
            <select className="field !w-auto" aria-label="Sample sex" value={tryIt.sex} onChange={(e) => setTryIt({ ...tryIt, sex: e.target.value as 'M' | 'F' })}><option value="M">Male</option><option value="F">Female</option></select>
          </div>
          <p className="mt-2 text-sm">{!parsed.success ? <span className="text-muted">To preview ratings, finish: {issueText(parsed.error.issues[0].path, parsed.error.issues[0].message)}{parsed.error.issues.length > 1 ? ` (+${parsed.error.issues.length - 1} more)` : ''}</span> : preview ? <Badge tone={preview.tone}>{preview.text}</Badge> : <span className="text-muted">Type a value to see how it would be rated.</span>}</p>
        </div>
      </section>

      <section className="space-y-3 rounded-lg border border-line bg-white p-4">
        <h3 className="font-semibold">5. Program exercises (optional)</h3>
        <p className="text-xs text-muted">Suggested in the athlete’s program when this test needs work.</p>
        <div className="grid gap-1 sm:grid-cols-2">
          {Object.entries(EXERCISES).map(([id, e]) => <label key={id} className="flex items-center gap-2"><input type="checkbox" checked={f.exercises.includes(id)} onChange={() => set('exercises', f.exercises.includes(id) ? f.exercises.filter((x) => x !== id) : f.exercises.length >= 8 ? f.exercises : [...f.exercises, id])} />{e.name}</label>)}
        </div>
      </section>

      {issues.length > 0 && <ErrorNote message={issues.join(' · ')} />}
      <Button disabled={busy} onClick={save}>{row ? 'Save changes' : copy ? 'Build new test' : 'Build test'}</Button>
    </div>
  );
}

// ------------------------------------------------------------------ an athlete's results on their client profile
export interface HistoryT {
  client: { id: string; full_name: string; email: string | null; date_of_birth: string | null };
  profile: (Athlete & { squad_number?: number | null }) | null;
  latest_profile: Partial<Record<DomainKey, number>>;
  tests: { test_key: string; name: string; unit: string; domain: DomainKey; custom: boolean; latest: { text: string; date: string } | null; change: { text: string; direction: string } | null; rating: { status: string; target: string; basis: string } | null; points: { id: string; session_name: string; date: string; text: string; status: string; pain_flag: boolean; notes: string | null }[] }[];
  sessions: { id: string; name: string; date: string; results: number }[];
  reports: ReportRow[];
}

/** Every performance test result and report for one client, grouped by test. Used on the client profile and the athlete drawer. */
export function ClientPerformancePanel({ customerId, history, onChanged }: { customerId: string; history?: HistoryT; onChanged?: () => Promise<void> | void }) {
  const d = useApi<HistoryT>(history ? null : `/api/admin/performance/athletes/${customerId}`);
  const [openTest, setOpenTest] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  if (!history && d.error) return null;
  const h = history ?? d.data;
  const reload = async () => { if (onChanged) await onChanged(); else await d.reload(); };
  return (
    <Panel title="Performance testing" pad={false} actions={<span className="flex flex-wrap gap-3"><a href={`/admin/performance?test_client=${customerId}`} className="text-sm font-semibold text-royal hover:underline">Start a testing session</a><a href="/admin/performance" className="text-sm font-semibold text-muted hover:underline">Open Performance Testing</a></span>}>
      {!h ? <div className="p-4"><Loading /></div> : (
        <div className="divide-y divide-line text-sm">
          <div className="space-y-2 px-4 py-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              {h.profile
                ? <p><span className="text-xs font-semibold uppercase tracking-wide text-muted">Testing profile </span>{[h.profile.team_name ?? 'No team', h.profile.sex === 'M' ? 'Male' : h.profile.sex === 'F' ? 'Female' : 'Sex not recorded', h.profile.position, h.profile.dominant_leg ? `${h.profile.dominant_leg} leg` : null, h.profile.status !== 'active' ? h.profile.status : null].filter(Boolean).join(' · ')}</p>
                : <p className="text-muted">No testing profile yet. Add one so results are compared with age- and sex-matched norms.</p>}
              <Button size="sm" variant="secondary" onClick={() => setEditing((x) => !x)}>{editing ? 'Cancel' : h.profile ? 'Edit testing profile' : 'Add testing profile'}</Button>
            </div>
            {editing && <TestingProfileForm customerId={customerId} profile={h.profile} onSaved={async () => { setEditing(false); await reload(); }} />}
            {!h.client.date_of_birth && <p className="text-xs text-warn">No date of birth on file: add it under Details so age-matched norms can be used.</p>}
            {h.tests.length > 0 && <ProfileChips p={h.latest_profile} />}
          </div>
          {h.tests.length === 0 ? <p className="px-4 py-3 text-muted">No test results yet.</p> : (
            <ul className="divide-y divide-line">
              {h.tests.map((t) => (
                <li key={t.test_key} className="px-4 py-2">
                  <button type="button" className="flex w-full flex-wrap items-start justify-between gap-2 text-left" onClick={() => setOpenTest(openTest === t.test_key ? null : t.test_key)} aria-expanded={openTest === t.test_key}>
                    <span className="min-w-0 flex-1">
                      <b>{t.name}</b>{t.custom && <Badge tone="sky" className="ml-1">Your test</Badge>}
                      <span className="block text-xs text-muted">{[t.change?.text ?? (t.points.length === 1 ? 'First test: baseline' : null), t.rating?.target].filter(Boolean).join(' · ')}</span>
                    </span>
                    <span className="flex items-center gap-2 whitespace-nowrap">
                      <b>{t.latest?.text ?? '–'}</b>
                      {t.rating && <Badge tone={STATUS_TONE[t.rating.status]}>{t.rating.status === 'work' ? 'work on' : t.rating.status}</Badge>}
                      <span className="text-xs text-muted">{t.points.length} test{t.points.length === 1 ? '' : 's'} {openTest === t.test_key ? '▴' : '▾'}</span>
                    </span>
                  </button>
                  {openTest === t.test_key && (
                    <table className="mt-2 w-full text-xs">
                      <tbody className="divide-y divide-line">
                        {[...t.points].reverse().map((p) => (
                          <tr key={p.id}><td className="py-1 pr-2">{fmtDate(p.date, false)}</td><td className="py-1 pr-2 text-muted">{p.session_name}</td><td className="py-1 pr-2 text-right font-semibold">{p.text}</td><td className="py-1">{p.status === 'invalid' && <Badge tone="amber">invalid</Badge>}{p.pain_flag && <Badge tone="red">pain</Badge>}{p.notes ? <span className="ml-1 text-muted">{p.notes}</span> : null}</td></tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </li>
              ))}
            </ul>
          )}
          {h.reports.length > 0 && (
            <div className="px-4 py-3">
              <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">Reports</p>
              <ul className="space-y-1">
                {h.reports.map((r) => (
                  <li key={r.id} className="flex flex-wrap items-center justify-between gap-2">
                    <span>{r.session_date ? fmtDate(r.session_date, false) : ''} · {r.session_name} <ReportBadges r={r} /></span>
                    {r.link && !r.link_expired ? <a href={r.link} target="_blank" rel="noopener" className="font-semibold text-royal hover:underline">Report ↗</a> : <span className="text-xs text-muted">Send a fresh link from the session</span>}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </Panel>
  );
}

/** Sex, team, position, kicking leg and status for testing: what age- and sex-matched norms and the squad view need. */
function TestingProfileForm({ customerId, profile, onSaved }: { customerId: string; profile: HistoryT['profile']; onSaved: () => Promise<void> }) {
  const teams = useApi<{ teams: Team[] }>('/api/admin/performance/teams');
  const [f, setF] = useState({ sex: profile?.sex ?? '', team_id: profile?.team_id ?? '', position: profile?.position ?? '', dominant_leg: profile?.dominant_leg ?? '', status: profile?.status ?? 'active' });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  async function save() {
    setBusy(true); setErr(null);
    try {
      await api(`/api/admin/performance/athletes/${customerId}`, { method: 'PATCH', body: { sex: f.sex || null, team_id: f.team_id || null, position: f.position || null, dominant_leg: f.dominant_leg || null, status: f.status } });
      await onSaved();
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  }
  return (
    <div className="space-y-3 rounded-lg border border-line bg-mist p-3">
      <div className="grid gap-3 sm:grid-cols-3">
        <div><label className="field-label" htmlFor={`tp-sex-${customerId}`}>Sex (for norms)</label><select id={`tp-sex-${customerId}`} className="field" value={f.sex} onChange={(e) => setF({ ...f, sex: e.target.value })}><option value="">Not recorded</option><option value="M">Male</option><option value="F">Female</option></select></div>
        <div><label className="field-label" htmlFor={`tp-team-${customerId}`}>Team</label><select id={`tp-team-${customerId}`} className="field" value={f.team_id} onChange={(e) => setF({ ...f, team_id: e.target.value })}><option value="">No team</option>{(teams.data?.teams ?? []).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></div>
        <div><label className="field-label" htmlFor={`tp-pos-${customerId}`}>Position</label><input id={`tp-pos-${customerId}`} className="field" value={f.position} onChange={(e) => setF({ ...f, position: e.target.value })} /></div>
        <div><label className="field-label" htmlFor={`tp-leg-${customerId}`}>Kicking leg</label><select id={`tp-leg-${customerId}`} className="field" value={f.dominant_leg} onChange={(e) => setF({ ...f, dominant_leg: e.target.value })}><option value="">–</option><option value="right">Right</option><option value="left">Left</option><option value="both">Both</option></select></div>
        <div><label className="field-label" htmlFor={`tp-st-${customerId}`}>Status</label><select id={`tp-st-${customerId}`} className="field" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}><option value="active">Active</option><option value="injured">Injured</option><option value="inactive">Inactive</option></select></div>
      </div>
      {err && <ErrorNote message={err} />}
      <Button size="sm" disabled={busy} onClick={save}>Save testing profile</Button>
    </div>
  );
}

/** A short athlete summary for the top of the client profile: latest scores, priorities and strengths. */
export function ClientTestingSnapshot({ history, onOpen }: { history: HistoryT; onOpen: () => void }) {
  const rated = history.tests.filter((t) => t.rating);
  const work = rated.filter((t) => t.rating!.status === 'work').map((t) => t.name);
  const good = rated.filter((t) => t.rating!.status === 'good').map((t) => t.name);
  const last = history.sessions[0];
  return (
    <div className="space-y-2 text-sm">
      {history.tests.length === 0 ? <p className="text-muted">Not tested yet.</p> : (
        <>
          <p>{history.tests.length} test{history.tests.length === 1 ? '' : 's'} across {history.sessions.length} session{history.sessions.length === 1 ? '' : 's'}{last ? ` · last tested ${fmtDate(last.date, false)}` : ''}</p>
          <ProfileChips p={history.latest_profile} />
          {good.length > 0 && <p><span className="font-semibold text-success">Strengths:</span> {good.slice(0, 4).join(', ')}{good.length > 4 ? ` +${good.length - 4}` : ''}</p>}
          {work.length > 0 && <p><span className="font-semibold text-danger">Priorities:</span> {work.slice(0, 4).join(', ')}{work.length > 4 ? ` +${work.length - 4}` : ''}</p>}
        </>
      )}
      <button type="button" className="font-semibold text-royal hover:underline" onClick={onOpen}>{history.tests.length ? 'All testing results' : 'Testing'} →</button>
    </div>
  );
}
