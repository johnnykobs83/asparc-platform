'use client';

import { useMemo, useState } from 'react';
import { ACTIVITY_KINDS, MEASUREMENT_FIELDS, type TrainingProgram, type TrainingSession } from '@/lib/db/types';
import { newId, type Block } from '@/lib/training/prescription';
import type { ActivityTarget, ProgramDay, ProgramPhase, ProgramStructure } from '@/lib/training/programs';
import { ApiError, api, useApi } from '../../api';
import { Badge, Button, Drawer, Empty, ErrorNote, Loading, Notice, Panel, useToast } from '../../ui';
import { BlockEditor } from './BlockEditor';
import { SessionPreview, useExerciseMap } from './Sessions';
import type { ExerciseView } from './Library';

const errText = (e: unknown) => {
  if (e instanceof ApiError && e.fields && Object.keys(e.fields).length) return Object.values(e.fields).join(' ');
  return e instanceof Error ? e.message : String(e);
};
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Australia/Melbourne' }).format(new Date());
const WEEKDAYS: [string, string][] = [['mon', 'Monday'], ['tue', 'Tuesday'], ['wed', 'Wednesday'], ['thu', 'Thursday'], ['fri', 'Friday'], ['sat', 'Saturday'], ['sun', 'Sunday']];
const ACTIVITY_LABEL: Record<string, string> = { steps: 'Steps', treadmill: 'Treadmill', rowing: 'Rowing', bike: 'Bike', walk: 'Walk', mobility: 'Mobility', other: 'Other' };
export const emptyStructure = (): ProgramStructure => ({ days: [], phases: [], activities: [] });
export const structureOf = (p: { structure: unknown }): ProgramStructure => {
  const s = (p.structure ?? {}) as Partial<ProgramStructure>;
  return { days: s.days ?? [], phases: s.phases ?? [], activities: s.activities ?? [] };
};

/** Program templates: build the weekly structure, phases and activity targets; assign to clients or groups. */
export function ProgramsTab({ onAssigned }: { onAssigned: () => void }) {
  const { data, error, loading, reload } = useApi<{ programs: TrainingProgram[] }>('/api/admin/training/programs');
  const lib = useExerciseMap();
  const [editing, setEditing] = useState<TrainingProgram | 'new' | null>(null);
  const [assigning, setAssigning] = useState<{ program?: TrainingProgram; session?: TrainingSession } | null>(null);
  const { toast, toastNode } = useToast();

  if (editing)
    return (
      <>
        {toastNode}
        <ProgramEditor
          program={editing === 'new' ? null : editing}
          exercises={lib.map}
          onClose={() => setEditing(null)}
          onSaved={async (p, msg) => {
            toast(msg);
            setEditing(p);
            await reload();
          }}
          onArchived={async () => {
            toast('Program archived');
            setEditing(null);
            await reload();
          }}
          onAssign={(p) => setAssigning({ program: p })}
        />
        {assigning && (
          <AssignDrawer
            {...assigning}
            onClose={() => setAssigning(null)}
            onDone={(msg) => {
              setAssigning(null);
              toast(msg);
              onAssigned();
            }}
          />
        )}
      </>
    );

  return (
    <Panel title="Program templates" actions={<Button size="sm" onClick={() => setEditing('new')}>New program</Button>}>
      {toastNode}
      {error && <ErrorNote message={error} />}
      {loading && !data && <Loading />}
      {data && data.programs.length === 0 && <Empty title="No programs yet">Create a program: training days built from blocks, phases for the weeks ahead, and activity targets.</Empty>}
      <div className="grid gap-3 sm:grid-cols-2">
        {data?.programs.map((p) => {
          const s = structureOf(p);
          return (
            <div key={p.id} className="rounded-xl border border-line bg-white p-4">
              <button type="button" className="text-left" onClick={() => setEditing(p)}>
                <p className="font-semibold hover:text-royal">{p.name}</p>
                <p className="mt-1 text-xs text-muted">
                  {p.weeks} weeks · {s.days.length} training day{s.days.length === 1 ? '' : 's'} a week{s.phases.length ? ` · ${s.phases.length} phases` : ''}
                </p>
                <p className="mt-2 text-sm text-muted">{s.days.map((d) => d.title || d.label).join(' · ')}</p>
              </button>
              <div className="mt-3 flex gap-2">
                <Button size="sm" onClick={() => setAssigning({ program: p })}>Assign</Button>
                <Button size="sm" variant="secondary" onClick={() => setEditing(p)}>Open</Button>
              </div>
            </div>
          );
        })}
      </div>
      {assigning && (
        <AssignDrawer
          {...assigning}
          onClose={() => setAssigning(null)}
          onDone={(msg) => {
            setAssigning(null);
            toast(msg);
            onAssigned();
          }}
        />
      )}
    </Panel>
  );
}

/** Edit a program – a template, or (copyOf set) one client's own copy. */
export function ProgramEditor({ program, exercises, onClose, onSaved, onArchived, onAssign, copyFor }: { program: TrainingProgram | null; exercises: Map<string, ExerciseView>; onClose: () => void; onSaved: (p: TrainingProgram, msg: string) => void; onArchived?: () => void; onAssign?: (p: TrainingProgram) => void; copyFor?: string }) {
  const [name, setName] = useState(program?.name ?? '');
  const [description, setDescription] = useState(program?.description ?? '');
  const [weeks, setWeeks] = useState(program?.weeks ?? 12);
  const [goals, setGoals] = useState((program?.goals ?? []).join('\n'));
  const [s, setS] = useState<ProgramStructure>(program ? structureOf(program) : emptyStructure());
  const [dayIdx, setDayIdx] = useState(0);
  const [preview, setPreview] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const up = (next: ProgramStructure) => {
    setS(next);
    setDirty(true);
  };
  const day = s.days[dayIdx];

  function addDay() {
    const free = WEEKDAYS.find(([k]) => !s.days.some((d) => d.key === k));
    if (!free) return;
    const days = [...s.days, { key: free[0], label: free[1], title: '', blocks: [] as Block[] }].sort((a, b) => WEEKDAYS.findIndex(([k]) => k === a.key) - WEEKDAYS.findIndex(([k]) => k === b.key));
    up({ ...s, days });
    setDayIdx(days.findIndex((d) => d.key === free[0]));
  }
  const setDay = (patch: Partial<ProgramDay>) => up({ ...s, days: s.days.map((d, i) => (i === dayIdx ? { ...d, ...patch } : d)) });
  const setPhase = (i: number, patch: Partial<ProgramPhase>) => up({ ...s, phases: s.phases.map((p, k) => (k === i ? { ...p, ...patch } : p)) });
  const setActivity = (i: number, patch: Partial<ActivityTarget>) => up({ ...s, activities: s.activities.map((a, k) => (k === i ? { ...a, ...patch } : a)) });

  async function save(asCopy = false) {
    setBusy(true);
    setErr(null);
    const body = { name: asCopy && program && name === program.name ? `${name} (copy)` : name, description: description || null, weeks, goals: goals.split('\n').map((g) => g.trim()).filter(Boolean), structure: { ...s, days: s.days.map((d) => ({ ...d, title: d.title || null })) } };
    try {
      const r: { program: TrainingProgram } = program && !asCopy ? await api(`/api/admin/training/programs/${program.id}`, { method: 'PATCH', body }) : await api('/api/admin/training/programs', { body });
      setDirty(false);
      onSaved(r.program, asCopy ? 'Saved as a new template' : copyFor ? `Saved ${copyFor}’s program` : 'Program saved');
    } catch (e) {
      setErr(errText(e));
    } finally {
      setBusy(false);
    }
  }
  async function archive() {
    if (!program || !onArchived || !window.confirm(`Archive the template "${program.name}"? Clients already on it keep their copy.`)) return;
    try {
      await api(`/api/admin/training/programs/${program.id}`, { method: 'PATCH', body: { archived: true } });
      onArchived();
    } catch (e) {
      setErr(errText(e));
    }
  }

  const input = 'mt-1 w-full rounded-md border border-line px-3 py-2 text-sm';
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button type="button" className="text-sm text-royal underline" onClick={() => (!dirty || window.confirm('Leave without saving your changes?')) && onClose()}>
          ← {copyFor ? 'Back to client' : 'All programs'}
        </button>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="secondary" onClick={() => setPreview(!preview)}>{preview ? 'Edit' : 'Preview'}</Button>
          {program && !copyFor && <Button size="sm" variant="secondary" disabled={busy} onClick={() => save(true)}>Save as new template</Button>}
          {program && !copyFor && onAssign && <Button size="sm" variant="secondary" disabled={dirty} title={dirty ? 'Save first' : undefined} onClick={() => onAssign(program)}>Assign</Button>}
          <Button size="sm" disabled={busy || name.trim().length < 2} onClick={() => save()}>{busy ? 'Saving…' : 'Save program'}</Button>
        </div>
      </div>
      {copyFor && <Notice>You’re editing {copyFor}’s own copy of this program. The template and other clients aren’t changed.</Notice>}
      {err && <ErrorNote message={err} />}
      <Panel>
        <div className="grid gap-3 sm:grid-cols-4">
          <label className="text-sm font-medium sm:col-span-3">
            Program name
            <input className={input} maxLength={160} value={name} onChange={(e) => { setName(e.target.value); setDirty(true); }} />
          </label>
          <label className="text-sm font-medium">
            Length (weeks)
            <input className={input} type="number" min={1} max={104} value={weeks} onChange={(e) => { setWeeks(Math.max(1, Math.min(104, Number(e.target.value) || 1))); setDirty(true); }} />
          </label>
          <label className="text-sm font-medium sm:col-span-2">
            Description
            <textarea className={input} rows={3} maxLength={4000} value={description} onChange={(e) => { setDescription(e.target.value); setDirty(true); }} />
          </label>
          <label className="text-sm font-medium sm:col-span-2">
            Goals <span className="font-normal text-muted">(one per line)</span>
            <textarea className={input} rows={3} value={goals} onChange={(e) => { setGoals(e.target.value); setDirty(true); }} />
          </label>
        </div>
      </Panel>

      <Panel title="Training days">
        <div className="mb-4 flex flex-wrap items-center gap-1.5">
          {s.days.map((d, i) => (
            <button key={d.key} type="button" onClick={() => setDayIdx(i)} className={`rounded-full px-3 py-1.5 text-sm ${i === dayIdx ? 'bg-royal text-white' : 'border border-line bg-white hover:border-royal'}`}>
              {d.label}
              {d.title ? <span className="opacity-75"> · {d.title}</span> : null}
            </button>
          ))}
          {s.days.length < 7 && <Button size="sm" variant="secondary" onClick={addDay}>+ Day</Button>}
        </div>
        {day ? (
          <div className="space-y-3">
            <div className="flex flex-wrap items-end gap-3">
              <label className="text-sm">
                <span className="block text-xs text-muted">Day</span>
                <select className="mt-1 rounded-md border border-line px-2 py-1.5" value={day.key} onChange={(e) => { const k = e.target.value; if (s.days.some((d, i) => d.key === k && i !== dayIdx)) return; setDay({ key: k, label: WEEKDAYS.find(([x]) => x === k)?.[1] ?? k }); }}>
                  {WEEKDAYS.map(([k, l]) => (
                    <option key={k} value={k} disabled={s.days.some((d, i) => d.key === k && i !== dayIdx)}>{l}</option>
                  ))}
                </select>
              </label>
              <label className="min-w-0 flex-1 text-sm">
                <span className="block text-xs text-muted">Focus</span>
                <input className="mt-1 w-full rounded-md border border-line px-2 py-1.5" maxLength={120} placeholder="e.g. Chest + Biceps" value={day.title ?? ''} onChange={(e) => setDay({ title: e.target.value })} />
              </label>
              <Button size="sm" variant="ghost" className="text-danger" onClick={() => { if (!window.confirm(`Remove ${day.label} from the program?`)) return; up({ ...s, days: s.days.filter((_, i) => i !== dayIdx) }); setDayIdx(0); }}>Remove day</Button>
            </div>
            {preview ? <SessionPreview name={`${day.label}${day.title ? ` — ${day.title}` : ''}`} blocks={day.blocks} exercises={exercises} /> : <BlockEditor blocks={day.blocks} onChange={(blocks) => setDay({ blocks })} exercises={exercises} />}
          </div>
        ) : (
          <p className="text-sm text-muted">Add the first training day.</p>
        )}
      </Panel>

      <Panel title="Phases" actions={<Button size="sm" variant="secondary" onClick={() => { const last = s.phases[s.phases.length - 1]; const from = last ? (last.to_week ?? last.from_week) + 1 : 1; up({ ...s, phases: [...s.phases, { id: newId(), from_week: Math.min(from, 104), to_week: null, label: `Week ${from} on`, guidance: '', sets: '', rir: '' }] }); }}>+ Phase</Button>}>
        <p className="mb-3 text-xs text-muted">How volume and effort change over the weeks. The client sees the current phase’s guidance on every session.</p>
        {s.phases.length === 0 && <p className="text-sm text-muted">No phases – the prescription stays the same every week.</p>}
        <div className="space-y-2">
          {s.phases.map((p, i) => (
            <div key={p.id} className="grid gap-2 rounded-lg border border-line p-2 text-sm sm:grid-cols-12">
              <label className="sm:col-span-1"><span className="block text-xs text-muted">From wk</span><input type="number" min={1} max={104} className="w-full rounded-md border border-line px-2 py-1" value={p.from_week} onChange={(e) => setPhase(i, { from_week: Math.max(1, Number(e.target.value) || 1) })} /></label>
              <label className="sm:col-span-1"><span className="block text-xs text-muted">To wk</span><input type="number" min={1} max={104} placeholder="end" className="w-full rounded-md border border-line px-2 py-1" value={p.to_week ?? ''} onChange={(e) => setPhase(i, { to_week: e.target.value === '' ? null : Number(e.target.value) })} /></label>
              <label className="sm:col-span-3"><span className="block text-xs text-muted">Name</span><input className="w-full rounded-md border border-line px-2 py-1" maxLength={80} value={p.label} onChange={(e) => setPhase(i, { label: e.target.value })} /></label>
              <label className="sm:col-span-3"><span className="block text-xs text-muted">Sets</span><input className="w-full rounded-md border border-line px-2 py-1" maxLength={60} placeholder="e.g. 2 working sets" value={p.sets ?? ''} onChange={(e) => setPhase(i, { sets: e.target.value })} /></label>
              <label className="sm:col-span-1"><span className="block text-xs text-muted">RIR</span><input className="w-full rounded-md border border-line px-2 py-1" maxLength={20} value={p.rir ?? ''} onChange={(e) => setPhase(i, { rir: e.target.value })} /></label>
              <div className="flex items-end justify-end sm:col-span-3"><Button size="sm" variant="ghost" className="text-danger" onClick={() => up({ ...s, phases: s.phases.filter((_, k) => k !== i) })}>Remove</Button></div>
              <label className="sm:col-span-12"><span className="block text-xs text-muted">Guidance</span><input className="w-full rounded-md border border-line px-2 py-1" maxLength={1000} value={p.guidance ?? ''} onChange={(e) => setPhase(i, { guidance: e.target.value })} /></label>
            </div>
          ))}
        </div>
      </Panel>

      <Panel title="Cardio and activity targets" actions={<Button size="sm" variant="secondary" onClick={() => up({ ...s, activities: [...s.activities, { id: newId(), kind: 'walk', label: 'Walk', target: '', per: 'week', optional: false }] })}>+ Target</Button>}>
        <p className="mb-3 text-xs text-muted">Recorded by the client as separate activities (steps, incline treadmill, rowing, mobility…).</p>
        <div className="space-y-2">
          {s.activities.map((a, i) => (
            <div key={a.id} className="flex flex-wrap items-end gap-2 text-sm">
              <label><span className="block text-xs text-muted">Kind</span><select className="rounded-md border border-line px-2 py-1" value={a.kind} onChange={(e) => setActivity(i, { kind: e.target.value as ActivityTarget['kind'] })}>{ACTIVITY_KINDS.map((k) => <option key={k} value={k}>{ACTIVITY_LABEL[k]}</option>)}</select></label>
              <label className="min-w-0 flex-1"><span className="block text-xs text-muted">Name</span><input className="w-full rounded-md border border-line px-2 py-1" maxLength={80} value={a.label} onChange={(e) => setActivity(i, { label: e.target.value })} /></label>
              <label className="min-w-0 flex-1"><span className="block text-xs text-muted">Target</span><input className="w-full rounded-md border border-line px-2 py-1" maxLength={80} placeholder="e.g. 20 min, 3× a week" value={a.target} onChange={(e) => setActivity(i, { target: e.target.value })} /></label>
              <label><span className="block text-xs text-muted">Per</span><select className="rounded-md border border-line px-2 py-1" value={a.per} onChange={(e) => setActivity(i, { per: e.target.value as 'day' | 'week' })}><option value="day">day</option><option value="week">week</option></select></label>
              <label className="flex items-center gap-1 pb-1.5"><input type="checkbox" checked={a.optional} onChange={(e) => setActivity(i, { optional: e.target.checked })} /> optional</label>
              <Button size="sm" variant="ghost" className="text-danger" onClick={() => up({ ...s, activities: s.activities.filter((_, k) => k !== i) })}>✕</Button>
            </div>
          ))}
          {s.activities.length === 0 && <p className="text-sm text-muted">No activity targets.</p>}
        </div>
      </Panel>
      {program && onArchived && !copyFor && <Button variant="ghost" size="sm" className="text-danger" onClick={archive}>Archive this template</Button>}
    </div>
  );
}

interface Targets {
  clients: { id: string; name: string; email: string | null }[];
  academy_groups: { ref: string; name: string; count: number }[];
  perf_teams: { ref: string; name: string; count: number }[];
  training_groups: { ref: string; name: string; count: number }[];
}

/** Assign a program (or one session) to a clinic client or a group. */
export function AssignDrawer({ program, session, onClose, onDone, presetClient }: { program?: TrainingProgram; session?: TrainingSession; onClose: () => void; onDone: (msg: string) => void; presetClient?: string }) {
  const t = useApi<Targets>('/api/admin/training/targets');
  const [kind, setKind] = useState<'client' | 'academy' | 'perf_team' | 'training_group'>('client');
  const [q, setQ] = useState('');
  const [clientId, setClientId] = useState(presetClient ?? '');
  const [groupRef, setGroupRef] = useState('');
  const [start, setStart] = useState(today());
  const [coach, setCoach] = useState('');
  const [more, setMore] = useState(false);
  const [nut, setNut] = useState({ calories: '', protein_g: '', carbs_g: '', fat_g: '' });
  const [meas, setMeas] = useState<Record<string, string>>({});
  const [profile, setProfile] = useState({ age: '', height_cm: '', start_weight_kg: '', days_per_week: '', facility: '', experience: '', objective: '' });
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const clients = useMemo(() => (t.data?.clients ?? []).filter((c) => !q || `${c.name} ${c.email ?? ''}`.toLowerCase().includes(q.toLowerCase())).slice(0, 50), [t.data, q]);
  const groups = kind === 'academy' ? t.data?.academy_groups : kind === 'perf_team' ? t.data?.perf_teams : kind === 'training_group' ? t.data?.training_groups : [];
  const num = (v: string) => (v.trim() === '' ? undefined : Number(v));

  async function submit() {
    setBusy(true);
    setErr(null);
    try {
      const prof = Object.fromEntries(Object.entries(profile).filter(([, v]) => v.trim() !== '').map(([k, v]) => [k, /^(age|height_cm|start_weight_kg|days_per_week)$/.test(k) ? Number(v) : v]));
      const nutrition = Object.fromEntries(Object.entries(nut).filter(([, v]) => v.trim() !== '').map(([k, v]) => [k, Number(v)]));
      const measurements = Object.fromEntries(Object.entries(meas).filter(([, v]) => v.trim() !== '').map(([k, v]) => [k, Number(v)]));
      const body = {
        ...(program ? { program_id: program.id } : { session_id: session!.id }),
        target: kind === 'client' ? { kind: 'client', customer_id: clientId } : { kind: 'group', group_kind: kind, group_ref: groupRef },
        start_date: start,
        coach: coach || null,
        ...(Object.keys(prof).length ? { profile: prof } : {}),
        ...(Object.keys(nutrition).length ? { nutrition } : {}),
        ...(kind === 'client' && Object.keys(measurements).length ? { measurements } : {}),
      };
      const r = await api<{ assignments: unknown[] }>('/api/admin/training/assign', { body });
      onDone(`Assigned to ${r.assignments.length} ${r.assignments.length === 1 ? 'client' : 'clients'}`);
    } catch (e) {
      setErr(errText(e));
    } finally {
      setBusy(false);
    }
  }
  void num;
  const input = 'mt-1 w-full rounded-md border border-line px-3 py-2 text-sm';
  const MLABEL: Record<string, string> = { weight_kg: 'Weight (kg)', height_cm: 'Height (cm)', chest_cm: 'Chest (cm)', waist_cm: 'Waist (cm)', shoulders_cm: 'Shoulders (cm)', arm_left_cm: 'Left arm (cm)', arm_right_cm: 'Right arm (cm)', thigh_left_cm: 'Left thigh (cm)', thigh_right_cm: 'Right thigh (cm)', body_fat_pct: 'Body fat (%)' };
  return (
    <Drawer open onClose={onClose} title={`Assign ${program?.name ?? session?.name ?? ''}`} wide>
      <div className="space-y-4 text-sm">
        {t.error && <ErrorNote message={t.error} />}
        {!t.data && <Loading />}
        {t.data && (
          <>
            <div className="flex flex-wrap gap-1.5">
              {([['client', 'Clinic client'], ['academy', 'Academy group'], ['perf_team', 'Testing team'], ['training_group', 'Training group']] as const).map(([k, l]) => (
                <button key={k} type="button" onClick={() => { setKind(k); setGroupRef(''); }} className={`rounded-full px-3 py-1.5 ${kind === k ? 'bg-royal text-white' : 'border border-line bg-white'}`}>{l}</button>
              ))}
            </div>
            {kind === 'client' ? (
              <div>
                <input className={input} placeholder="Search clients by name or email" value={q} onChange={(e) => setQ(e.target.value)} />
                <div className="mt-2 max-h-56 overflow-y-auto rounded-lg border border-line">
                  {clients.map((c) => (
                    <label key={c.id} className={`flex cursor-pointer items-center gap-2 px-3 py-2 hover:bg-mist ${clientId === c.id ? 'bg-mist' : ''}`}>
                      <input type="radio" name="client" checked={clientId === c.id} onChange={() => setClientId(c.id)} />
                      <span className="font-medium">{c.name}</span>
                      <span className="text-xs text-muted">{c.email}</span>
                    </label>
                  ))}
                  {clients.length === 0 && <p className="p-3 text-muted">No clients match. Add the client in Clients first.</p>}
                </div>
              </div>
            ) : (
              <div className="space-y-1">
                {(groups ?? []).map((g) => (
                  <label key={g.ref} className="flex items-center gap-2">
                    <input type="radio" name="group" checked={groupRef === g.ref} onChange={() => setGroupRef(g.ref)} />
                    <span>{g.name}</span> <Badge>{g.count}</Badge>
                  </label>
                ))}
                {(groups ?? []).length === 0 && <p className="text-muted">None yet.{kind === 'training_group' ? ' Create a training group under Clients & progress.' : ''}</p>}
                <p className="text-xs text-muted">Everyone in the group gets the same program. Each person logs their own training.</p>
              </div>
            )}
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="font-medium">Start date<input type="date" className={input} value={start} onChange={(e) => setStart(e.target.value)} /></label>
              <label className="font-medium">Coach email <span className="font-normal text-muted">(blank = you)</span><input type="email" className={input} value={coach} onChange={(e) => setCoach(e.target.value)} /></label>
            </div>
            <button type="button" className="text-royal underline" onClick={() => setMore(!more)}>{more ? 'Hide' : 'Add'} starting details, nutrition targets and measurements</button>
            {more && (
              <div className="space-y-3 rounded-lg border border-line p-3">
                <p className="text-xs text-muted">Only fill in what the client has actually given you – leave the rest blank.</p>
                <div className="grid gap-2 sm:grid-cols-4">
                  {([['age', 'Age'], ['height_cm', 'Height (cm)'], ['start_weight_kg', 'Starting weight (kg)'], ['days_per_week', 'Days a week']] as const).map(([k, l]) => (
                    <label key={k} className="text-xs text-muted">{l}<input type="number" className="mt-0.5 w-full rounded-md border border-line px-2 py-1 text-sm text-charcoal" value={profile[k]} onChange={(e) => setProfile({ ...profile, [k]: e.target.value })} /></label>
                  ))}
                  {([['facility', 'Training facility'], ['experience', 'Training experience'], ['objective', 'Objective']] as const).map(([k, l]) => (
                    <label key={k} className="text-xs text-muted sm:col-span-4">{l}<input className="mt-0.5 w-full rounded-md border border-line px-2 py-1 text-sm text-charcoal" maxLength={200} value={profile[k]} onChange={(e) => setProfile({ ...profile, [k]: e.target.value })} /></label>
                  ))}
                </div>
                <p className="font-medium">Daily nutrition targets</p>
                <div className="grid grid-cols-4 gap-2">
                  {([['calories', 'kcal'], ['protein_g', 'Protein g'], ['carbs_g', 'Carbs g'], ['fat_g', 'Fat g']] as const).map(([k, l]) => (
                    <label key={k} className="text-xs text-muted">{l}<input type="number" className="mt-0.5 w-full rounded-md border border-line px-2 py-1 text-sm text-charcoal" value={nut[k]} onChange={(e) => setNut({ ...nut, [k]: e.target.value })} /></label>
                  ))}
                </div>
                {kind === 'client' && (
                  <>
                    <p className="font-medium">Starting measurements</p>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                      {MEASUREMENT_FIELDS.map((k) => (
                        <label key={k} className="text-xs text-muted">{MLABEL[k]}<input type="number" step="0.1" className="mt-0.5 w-full rounded-md border border-line px-2 py-1 text-sm text-charcoal" value={meas[k] ?? ''} onChange={(e) => setMeas({ ...meas, [k]: e.target.value })} /></label>
                      ))}
                    </div>
                  </>
                )}
              </div>
            )}
            {err && <ErrorNote message={err} />}
            <div className="flex gap-2">
              <Button disabled={busy || (kind === 'client' ? !clientId : !groupRef)} onClick={submit}>{busy ? 'Assigning…' : 'Assign'}</Button>
              <Button variant="secondary" onClick={onClose}>Cancel</Button>
            </div>
          </>
        )}
      </div>
    </Drawer>
  );
}
