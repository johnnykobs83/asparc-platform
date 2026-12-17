'use client';

import { useEffect, useMemo, useState } from 'react';
import { DOMAINS, REFS, TEST, VISIBLE_TESTS, type DomainKey, type TestDef } from '@/lib/performance/catalog';
import { api, fmtDate, fmtMoney, useApi } from '../api';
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

function ProfileChips({ p }: { p: Partial<Record<DomainKey, number>> | undefined }) {
  const ks = DOMAINS.filter((d) => typeof p?.[d.key] === 'number');
  if (!ks.length) return <span className="text-xs text-muted">Not rated yet</span>;
  return (
    <span className="flex flex-wrap gap-1">
      {ks.map((d) => { const v = p![d.key]!; return <Badge key={d.key} tone={v >= 85 ? 'green' : v >= 70 ? 'blue' : v >= 50 ? 'amber' : 'red'}>{d.name.split(' ')[0]} {v}</Badge>; })}
    </span>
  );
}

type Tab = 'squad' | 'sessions' | 'athletes' | 'library';

/** Performance Testing: squads, testing sessions, results entry, research-rated reports and programs to buy. */
export function PerformanceSection({ can }: { can: (p: string) => boolean }) {
  const data = useApi<{ teams: Team[]; athletes: Athlete[]; sessions: SessionRow[] }>('/api/admin/performance');
  const [tab, setTab] = useState<Tab>('squad');
  const [openSession, setOpenSession] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const { toast, toastNode } = useToast();
  const teams = data.data?.teams ?? [], athletes = data.data?.athletes ?? [], sessions = data.data?.sessions ?? [];
  const notReady = data.error && /perf_|PGRST205|does not exist/i.test(data.error);

  return (
    <div className="space-y-6">
      {toastNode}
      <PageHeader
        title="Performance Testing"
        description="Run a testing day for a squad or one athlete, enter results, and send each athlete a report that compares them with published research norms for their age and sex, tracks their progress, and offers programs they can buy."
        actions={<Button onClick={() => { setTab('sessions'); setCreating(true); }}>New testing session</Button>}
      />
      <nav className="flex flex-wrap gap-2" aria-label="Performance testing">
        {([['squad', 'Squad overview'], ['sessions', `Sessions (${sessions.length})`], ['athletes', `Athletes & teams (${athletes.length})`], ['library', 'Test library & evidence']] as [Tab, string][]).map(([k, l]) => (
          <button key={k} type="button" onClick={() => setTab(k)} className={`rounded-full px-4 py-2 text-sm font-semibold ${tab === k ? 'bg-royal text-white' : 'bg-white text-ink ring-1 ring-line hover:bg-mist'}`}>{l}</button>
        ))}
      </nav>

      {data.loading && !data.data ? <Loading /> : notReady ? (
        <ErrorNote message="The performance testing tables aren’t in the database yet. Run supabase/migrations/20261218000022_performance_testing.sql." />
      ) : data.error ? <ErrorNote message={data.error} /> : (
        <>
          {tab === 'squad' && <SquadTab teams={teams} />}
          {tab === 'sessions' && <SessionsTab sessions={sessions} teams={teams} athletes={athletes} creating={creating} setCreating={setCreating} onOpen={setOpenSession} onCreated={async (id) => { await data.reload(); setOpenSession(id); toast('Session created: enter results'); }} onError={(m) => toast(m, 'err')} />}
          {tab === 'athletes' && <AthletesTab teams={teams} athletes={athletes} canDelete={can('data:delete')} onChanged={async (m) => { toast(m); await data.reload(); }} onError={(m) => toast(m, 'err')} />}
          {tab === 'library' && <LibraryTab />}
        </>
      )}

      <Drawer wide open={!!openSession} onClose={() => { setOpenSession(null); void data.reload(); }} title={sessions.find((s) => s.id === openSession)?.name ?? 'Testing session'}>
        {openSession && <SessionDetail id={openSession} athletes={athletes} canDelete={can('data:delete')} onToast={toast} onDeleted={async () => { setOpenSession(null); toast('Session deleted'); await data.reload(); }} />}
      </Drawer>
    </div>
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
  const set = new Set(value);
  const toggle = (k: string) => { const n = new Set(set); n.has(k) ? n.delete(k) : n.add(k); onChange(VISIBLE_TESTS.map((t) => t.key).filter((x) => n.has(x))); };
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {DOMAINS.map((d) => (
        <fieldset key={d.key} className="rounded-lg border border-line p-3">
          <legend className="px-1 text-xs font-semibold uppercase tracking-wide text-muted">{d.name}</legend>
          {VISIBLE_TESTS.filter((t) => t.domain === d.key).map((t) => (
            <label key={t.key} className="flex items-center gap-2 py-0.5 text-sm">
              <input type="checkbox" checked={set.has(t.key)} onChange={() => toggle(t.key)} />
              <span>{t.name}{t.norms.length ? <span className="ml-1 text-[10px] font-semibold uppercase text-success">norms</span> : null}</span>
            </label>
          ))}
        </fieldset>
      ))}
    </div>
  );
}

const PRESETS: [string, string[]][] = [
  ['Junior football battery', ['height_cm', 'sitting_height_cm', 'body_mass_kg', 'sprint_10m', 'sprint_30m', 'broad_jump', 'sl_broad_jump_left', 'sl_broad_jump_right', 'shuttle_20m', 'knee_to_wall_left', 'knee_to_wall_right', 'sit_and_reach']],
  ['Senior football battery', ['body_mass_kg', 'sprint_10m', 'sprint_40m', 'max_velocity', 'broad_jump', 'sl_broad_jump_left', 'sl_broad_jump_right', 't_test', 'yoyo_ir1', 'knee_to_wall_left', 'knee_to_wall_right', 'hip_ir_left', 'hip_ir_right', 'hip_er_left', 'hip_er_right', 'squat_lv']],
  ['Mobility screen', ['knee_to_wall_left', 'knee_to_wall_right', 'hip_ir_left', 'hip_ir_right', 'hip_er_left', 'hip_er_right', 'hip_abd_left', 'hip_abd_right', 'sit_and_reach']],
];

function SessionsTab({ sessions, teams, athletes, creating, setCreating, onOpen, onCreated, onError }: { sessions: SessionRow[]; teams: Team[]; athletes: Athlete[]; creating: boolean; setCreating: (v: boolean) => void; onOpen: (id: string) => void; onCreated: (id: string) => Promise<void>; onError: (m: string) => void }) {
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Australia/Melbourne' });
  const [f, setF] = useState({ name: '', date: today, team_id: '', location: '', surface: '', tester: '', tests: PRESETS[0][1], athlete_ids: [] as string[] });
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
      const r = await api<{ session: { id: string } }>('/api/admin/performance/sessions', { body: { ...f, team_id: f.team_id || null, location: f.location || null, surface: f.surface || null, tester: f.tester || null, athlete_ids: f.team_id ? [] : f.athlete_ids } });
      setCreating(false);
      setF((x) => ({ ...x, name: '', athlete_ids: [] }));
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
                <option value="">Individual athletes (choose below)</option>{teams.map((t) => <option key={t.id} value={t.id}>{t.name} ({t.athletes})</option>)}
              </select>
            </div>
            <div><label className="field-label" htmlFor="ps-loc">Location and surface</label><div className="flex gap-2"><input id="ps-loc" className="field" placeholder="Location" value={f.location} onChange={(e) => setF({ ...f, location: e.target.value })} /><input className="field" placeholder="Surface" aria-label="Surface" value={f.surface} onChange={(e) => setF({ ...f, surface: e.target.value })} /></div></div>
          </div>
          {!f.team_id && (
            <div className="mt-4">
              <p className="field-label">Athletes</p>
              {athletes.length === 0 ? <p className="text-sm text-muted">Add athletes under Athletes &amp; teams first.</p> : (
                <div className="flex max-h-40 flex-wrap gap-2 overflow-y-auto">
                  {athletes.filter((a) => a.status !== 'inactive').map((a) => {
                    const on = f.athlete_ids.includes(a.customer_id);
                    return <button key={a.customer_id} type="button" onClick={() => setF({ ...f, athlete_ids: on ? f.athlete_ids.filter((x) => x !== a.customer_id) : [...f.athlete_ids, a.customer_id] })} className={`rounded-full px-3 py-1 text-sm ring-1 ${on ? 'bg-royal text-white ring-royal' : 'bg-white ring-line'}`}>{a.full_name}</button>;
                  })}
                </div>
              )}
            </div>
          )}
          <div className="mt-4 space-y-2">
            <div className="flex flex-wrap items-center gap-2"><span className="field-label !mb-0">Tests</span>{PRESETS.map(([n, t]) => <Button key={n} size="sm" variant="secondary" onClick={() => setF({ ...f, tests: t })}>{n}</Button>)}</div>
            <TestPicker value={f.tests} onChange={(tests) => setF({ ...f, tests })} />
          </div>
          <div className="mt-4"><Button disabled={busy || f.name.trim().length < 2 || (!f.team_id && !f.athlete_ids.length) || !f.tests.length} onClick={create}>Create and enter results</Button></div>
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

function SessionDetail({ id, athletes: allAthletes, canDelete, onToast, onDeleted }: { id: string; athletes: Athlete[]; canDelete: boolean; onToast: (m: string, tone?: 'ok' | 'err') => void; onDeleted: () => Promise<void> }) {
  const d = useApi<{ session: SessionRow & { surface: string | null; tester: string | null; notes: string | null }; athletes: Athlete[]; results: Result[]; reports: ReportRow[] }>(`/api/admin/performance/sessions/${id}`);
  const [cells, setCells] = useState<Record<string, string>>({});
  const [dirty, setDirty] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [editTests, setEditTests] = useState(false);
  const [openReport, setOpenReport] = useState<string | null>(null);
  const [addAthlete, setAddAthlete] = useState('');
  const s = d.data?.session;
  const tests = useMemo(() => (s?.tests ?? []).map((k) => TEST[k]).filter(Boolean), [s?.tests]);
  useEffect(() => {
    if (!d.data) return;
    const c: Record<string, string> = {};
    for (const r of d.data.results) c[`${r.customer_id}|${r.test_key}`] = cellText(TEST[r.test_key], r);
    setCells(c);
    setDirty(new Set());
  }, [d.data]);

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
        <Notice tone="warn">{missingSex ? `${missingSex} athlete${missingSex === 1 ? ' has' : 's have'} no sex recorded` : ''}{missingSex && missingDob ? ' and ' : ''}{missingDob ? `${missingDob} no date of birth` : ''}. Without them, results are tracked against the athlete’s own previous tests only, because norms are age- and sex-specific. Add them under Athletes &amp; teams.</Notice>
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
                  <td className="sticky left-0 whitespace-nowrap bg-white px-3 py-1.5 font-medium">{a.full_name}<span className="block text-xs font-normal text-muted">{[a.age != null ? `${a.age} y` : null, a.sex].filter(Boolean).join(' · ') || 'age/sex missing'}</span></td>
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
        <div className="flex flex-wrap items-center gap-2">
          <select className="field !w-auto !py-1.5 !text-sm" aria-label="Add an athlete" value={addAthlete} onChange={(e) => setAddAthlete(e.target.value)}>
            <option value="">Add an athlete…</option>
            {allAthletes.filter((a) => !s.athlete_ids.includes(a.customer_id)).map((a) => <option key={a.customer_id} value={a.customer_id}>{a.full_name}</option>)}
          </select>
          <Button size="sm" variant="secondary" disabled={!addAthlete || busy} onClick={() => void run(() => api(`/api/admin/performance/sessions/${id}`, { method: 'PATCH', body: { athlete_ids: [...s.athlete_ids, addAthlete] } }), 'Athlete added').then(() => setAddAthlete(''))}>Add</Button>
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
    </div>
  );
}

// ------------------------------------------------------------------ library
function LibraryTab() {
  const [open, setOpen] = useState<string | null>(null);
  const t = open ? TEST[open] : null;
  return (
    <div className="space-y-6">
      <Notice>Every rating comes from a published norm for a matching population and protocol, or a stated ASPARC coaching standard informed by the cited research. Where no norm fits the athlete’s age, sex and the test method, the result is tracked against their own previous results, and a change only counts when it is bigger than the test’s measurement noise. Norms are part of the code, so they can’t be edited by accident.</Notice>
      {DOMAINS.map((d) => {
        const ts = VISIBLE_TESTS.filter((x) => x.domain === d.key);
        return (
          <Panel key={d.key} title={d.name}>
            <ul className="divide-y divide-line text-sm">
              {ts.map((x) => (
                <li key={x.key} className="flex flex-wrap items-start justify-between gap-2 py-2">
                  <span className="min-w-0 flex-1"><b>{x.name}</b> <span className="text-muted">{x.unit}</span>
                    <span className="block text-xs text-muted">{x.norms.length ? x.norms.map((n) => `${n.kind === 'percentile' ? 'Percentiles' : n.basis === 'research' ? 'Normal range' : 'ASPARC target'}: ${n.population}`).join(' · ') : 'No matching published norm: tracked against the athlete’s own results'}</span>
                  </span>
                  <Button size="sm" variant="ghost" onClick={() => setOpen(x.key)}>Protocol</Button>
                </li>
              ))}
            </ul>
          </Panel>
        );
      })}
      <Panel title="References">
        <ol className="list-decimal space-y-1 pl-5 text-xs text-muted">{Object.values(REFS).map((r) => <li key={r}>{r}</li>)}</ol>
      </Panel>
      <Drawer open={!!t} onClose={() => setOpen(null)} title={t?.name ?? ''}>
        {t && (
          <div className="space-y-4 text-sm">
            <p>{t.why}{t.whyRef ? <span className="text-muted"> ({REFS[t.whyRef].split('.')[0]})</span> : null}</p>
            <KV items={[['Equipment', t.protocol.equipment], ['Set-up', t.protocol.setup], ['Procedure', t.protocol.procedure], ['Scoring', t.protocol.scoring], ['Common errors', t.protocol.errors], ['Safety', t.protocol.safety], ['Real change', `${t.noise.abs != null ? `more than ${t.noise.abs}${t.unit === '°' ? '°' : ` ${t.unit}`}` : `more than ${t.noise.pct}%`} (${t.noise.basis === 'research' ? 'published measurement error' : 'ASPARC standard'})`]]} />
            {t.norms.map((n, i) => <p key={i} className="text-xs text-muted"><b>{n.kind === 'percentile' ? 'Percentile norms' : n.basis === 'research' ? 'Normal range' : 'ASPARC target'}</b> · {n.population}{n.kind === 'cut' ? ` · ${n.target}` : ''} · {REFS[n.ref]}</p>)}
            <p className="text-xs text-muted">Domain: {DOMAIN_NAME[t.domain]}</p>
          </div>
        )}
      </Drawer>
    </div>
  );
}
