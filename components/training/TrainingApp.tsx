'use client';

import { useEffect, useMemo, useState } from 'react';
import { MEASUREMENT_FIELDS, type ActivityLog, type WorkoutLog } from '@/lib/db/types';
import { ACTUAL_FIELDS, describeActual, describePrescribed, type ActualRow, type LogEntry } from '@/lib/training/logs';
import type { ClientDay, ClientItem, ClientProgram, ClientTraining } from '@/lib/training/member';
import { ExerciseFigure } from './ExerciseFigure';

const MLABEL: Record<string, string> = { weight_kg: 'Weight (kg)', height_cm: 'Height (cm)', chest_cm: 'Chest (cm)', waist_cm: 'Waist (cm)', shoulders_cm: 'Shoulders (cm)', arm_left_cm: 'Left arm (cm)', arm_right_cm: 'Right arm (cm)', thigh_left_cm: 'Left thigh (cm)', thigh_right_cm: 'Right thigh (cm)', body_fat_pct: 'Body fat (%)' };
const KIND_LABEL: Record<string, string> = { steps: 'Steps', treadmill: 'Treadmill', rowing: 'Rowing', bike: 'Bike', walk: 'Walk', mobility: 'Mobility', other: 'Other' };
const niceDate = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric', month: 'short' });

async function send<T>(url: string, method: string, body?: unknown): Promise<T> {
  const r = await fetch(url, { method, headers: body ? { 'Content-Type': 'application/json' } : undefined, body: body ? JSON.stringify(body) : undefined, credentials: 'same-origin', cache: 'no-store' });
  const j = (await r.json().catch(() => ({}))) as T & { error?: string; fields?: Record<string, string> };
  if (!r.ok) throw new Error(j.fields && Object.keys(j.fields).length ? Object.values(j.fields).join(' ') : j.error ?? `Something went wrong (${r.status})`);
  return j;
}

/** How many set rows to show: the prescribed sets, capped by the current phase (e.g. "about 2 working sets"). */
function rowsFor(item: ClientItem, phaseSets: string | null | undefined): number {
  const cat = item.exercise.category;
  const p = item.prescription;
  const first = (v?: string) => {
    const m = v?.match(/\d+/);
    return m ? Number(m[0]) : null;
  };
  let n = first(cat === 'conditioning' ? p.rounds ?? p.sets : cat === 'running' ? p.reps : p.sets) ?? 1;
  const cap = first(phaseSets ?? undefined);
  if (cap && cat === 'resistance' && cap < n) n = cap;
  return Math.max(1, Math.min(n, 20));
}

type Draft = Record<string, { rows: ActualRow[]; done: boolean; notes: string }>;

/** Members area → My Training: today's session with pictures and logging, activity, progress. */
export function TrainingApp({ initial }: { initial: ClientTraining }) {
  const [data, setData] = useState(initial);
  const [pi, setPi] = useState(0);
  const [tab, setTab] = useState<'session' | 'activity' | 'progress'>('session');
  const [toast, setToast] = useState<{ text: string; err?: boolean } | null>(null);
  const program = data.programs[pi];
  const flash = (text: string, err = false) => {
    setToast({ text, err });
    setTimeout(() => setToast(null), 3500);
  };
  async function refresh() {
    try {
      setData(await send<ClientTraining>('/api/members/training', 'GET'));
    } catch {
      /* keep what we have */
    }
  }

  if (!program)
    return (
      <div className="card p-6">
        <h2 className="text-2xl uppercase">No program yet</h2>
        <p className="mt-2 text-muted">Your ASPARC coach hasn’t assigned you a program yet. Once they do, it appears here with every session, the exercise pictures and a log for your sets.</p>
      </div>
    );

  return (
    <div className="space-y-5">
      {data.programs.length > 1 && (
        <div className="flex flex-wrap gap-2">
          {data.programs.map((p, i) => (
            <button key={p.assignment_id} type="button" onClick={() => setPi(i)} className={`rounded-full px-3 py-1.5 text-sm ${i === pi ? 'bg-royal text-white' : 'border border-line bg-white'}`}>{p.name}</button>
          ))}
        </div>
      )}
      <ProgramHeader p={program} />
      <div className="sticky top-16 z-10 -mx-1 flex gap-1.5 bg-mist/95 px-1 py-2 backdrop-blur" role="tablist">
        {([['session', 'Session'], ['activity', 'Activity'], ['progress', 'Progress']] as const).map(([k, l]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={`flex-1 rounded-full px-3 py-2 text-sm font-semibold ${tab === k ? 'bg-royal text-white' : 'border border-line bg-white text-charcoal'}`}>{l}</button>
        ))}
      </div>
      {tab === 'session' && <SessionTab data={data} program={program} onSaved={async (msg) => { flash(msg); await refresh(); }} onError={(m) => flash(m, true)} />}
      {tab === 'activity' && <ActivityTab data={data} program={program} onSaved={async (msg) => { flash(msg); await refresh(); }} onError={(m) => flash(m, true)} />}
      {tab === 'progress' && <ProgressTab data={data} onSaved={async (msg) => { flash(msg); await refresh(); }} onError={(m) => flash(m, true)} />}
      {toast && (
        <div role="status" className={`fixed inset-x-4 bottom-6 z-50 mx-auto max-w-md rounded-xl px-4 py-3 text-center font-semibold text-white shadow-lg ${toast.err ? 'bg-danger' : 'bg-charcoal'}`}>{toast.text}</div>
      )}
    </div>
  );
}

function ProgramHeader({ p }: { p: ClientProgram }) {
  const started = p.week >= 1;
  return (
    <div className="card overflow-hidden">
      <div className="bg-royal px-5 py-4 text-white">
        <p className="text-xs font-semibold uppercase tracking-wider text-white/70">{started ? `Week ${p.week} of ${p.weeks}` : `Starts ${niceDate(p.start_date)}`}{p.status === 'paused' ? ' · paused' : ''}</p>
        <h2 className="mt-1 text-2xl uppercase leading-tight">{p.name}</h2>
      </div>
      {p.phase && (
        <div className="border-b border-line bg-sky/10 px-5 py-3 text-sm">
          <p className="font-semibold text-royal">{p.phase.label}</p>
          <p className="mt-0.5">{[p.phase.sets, p.phase.rir ? `About ${p.phase.rir} reps in reserve` : null].filter(Boolean).join(' · ')}</p>
          {p.phase.guidance && <p className="mt-1 text-muted">{p.phase.guidance}</p>}
        </div>
      )}
      {p.goals.length > 0 && (
        <details className="px-5 py-3 text-sm">
          <summary className="cursor-pointer font-semibold">Goals</summary>
          <ol className="mt-2 list-decimal space-y-0.5 pl-5">{p.goals.map((g) => <li key={g}>{g}</li>)}</ol>
          {p.description && <p className="mt-2 text-muted">{p.description}</p>}
        </details>
      )}
    </div>
  );
}

function SessionTab({ data, program, onSaved, onError }: { data: ClientTraining; program: ClientProgram; onSaved: (m: string) => void; onError: (m: string) => void }) {
  const defaultDay = program.days.find((d) => d.key === data.today_key)?.key ?? program.days[0]?.key;
  const [dayKey, setDayKey] = useState(defaultDay);
  const [date, setDate] = useState(data.today);
  const day = program.days.find((d) => d.key === dayKey) ?? program.days[0];
  const existing = useMemo(() => data.logs.find((l) => l.assignment_id === program.assignment_id && l.day_key === day?.key && l.performed_on === date) ?? null, [data.logs, program, day, date]);
  const [draft, setDraft] = useState<Draft>({});
  const [rpe, setRpe] = useState('');
  const [mins, setMins] = useState('');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [openEx, setOpenEx] = useState<ClientItem | null>(null);

  useEffect(() => {
    if (!day) return;
    const d: Draft = {};
    const logged = new Map(((existing?.entries ?? []) as LogEntry[]).map((e) => [e.item_id, e]));
    for (const b of day.blocks)
      for (const it of b.items) {
        const prev = logged.get(it.id);
        d[it.id] = prev ? { rows: prev.rows.length ? prev.rows : [{}], done: prev.done, notes: prev.notes ?? '' } : { rows: Array.from({ length: rowsFor(it, program.phase?.sets) }, () => ({})), done: false, notes: '' };
      }
    setDraft(d);
    setRpe(existing?.session_rpe != null ? String(existing.session_rpe) : '');
    setMins(existing?.duration_min != null ? String(existing.duration_min) : '');
    setNotes(existing?.notes ?? '');
  }, [day, existing, program.phase?.sets]);

  if (!day) return <p className="text-muted">No training days in this program yet.</p>;
  const setRow = (id: string, i: number, key: string, v: string) =>
    setDraft((d) => {
      const rows = d[id].rows.map((r, k) => (k === i ? { ...r, [key]: v === '' ? null : Number(v) } : r));
      return { ...d, [id]: { ...d[id], rows, done: d[id].done || v !== '' } };
    });

  async function save() {
    setBusy(true);
    try {
      const entries = day!.blocks.flatMap((b) => b.items.map((it) => ({ item_id: it.id, exercise_id: it.exercise.id, name: it.exercise.name, category: it.exercise.category, rows: (draft[it.id]?.rows ?? []).filter((r) => Object.values(r).some((x) => x != null)), done: draft[it.id]?.done ?? false, notes: draft[it.id]?.notes || null })));
      await send('/api/members/training/workouts', 'POST', { assignment_id: program.assignment_id, day_key: day!.key, performed_on: date, entries, session_rpe: rpe === '' ? null : Number(rpe), duration_min: mins === '' ? null : Number(mins), notes: notes || null });
      onSaved(existing ? 'Session updated' : 'Session saved – nice work');
    } catch (e) {
      onError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex gap-1.5 overflow-x-auto pb-1">
        {program.days.map((d) => (
          <button key={d.key} type="button" onClick={() => setDayKey(d.key)} className={`shrink-0 rounded-xl border px-3 py-2 text-left text-sm ${d.key === day.key ? 'border-royal bg-white ring-2 ring-royal/30' : 'border-line bg-white'}`}>
            <span className="block font-semibold">{d.label.slice(0, 3)}{d.key === data.today_key ? ' · today' : ''}</span>
            <span className="block text-xs text-muted">{d.title}</span>
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h3 className="text-xl font-bold uppercase">{day.label}{day.title ? ` · ${day.title}` : ''}</h3>
          {existing && <p className="text-sm font-medium text-success">Logged for {niceDate(date)} – changes update it</p>}
        </div>
        <label className="text-xs text-muted">Date<input type="date" className="field mt-0.5 !py-1.5" value={date} max={data.today} onChange={(e) => setDate(e.target.value)} /></label>
      </div>
      {day.blocks.map((b) => (
        <section key={b.id} className="space-y-2">
          <div className="flex items-baseline justify-between">
            <h4 className="font-display text-lg font-bold uppercase text-royal">{b.name}</h4>
            {b.duration_min ? <span className="text-xs text-muted">{b.duration_min} min</span> : null}
          </div>
          {b.instructions && <p className="text-sm text-muted">{b.instructions}</p>}
          {b.items.map((it) => {
            const d = draft[it.id];
            if (!d) return null;
            const fields = ACTUAL_FIELDS[it.exercise.category].filter((f) => it.exercise.category !== 'resistance' || f.key !== 'duration_s' || it.prescription.duration_s);
            const shown = it.exercise.category === 'resistance' && !it.prescription.duration_s ? fields.filter((f) => f.key !== 'duration_s') : fields;
            return (
              <article key={it.id} className={`card overflow-hidden ${d.done ? 'border-success/50' : ''}`}>
                <button type="button" className="flex w-full items-center gap-3 p-3 text-left" onClick={() => setOpenEx(it)}>
                  <div className="w-28 shrink-0 sm:w-36">
                    {it.exercise.media.find((m) => m.kind === 'image') ? <img src={it.exercise.media.find((m) => m.kind === 'image')!.url} alt="" className="aspect-[2/1] w-full rounded-lg object-cover" /> : <ExerciseFigure illustration={it.exercise.illustration} category={it.exercise.category} className="overflow-hidden rounded-lg" />}
                  </div>
                  <div className="min-w-0">
                    <p className="font-semibold leading-tight">{it.exercise.name}</p>
                    <p className="mt-0.5 text-sm text-royal">{it.rx}</p>
                    {it.last && <p className="mt-0.5 text-xs text-muted">Last time ({niceDate(it.last.date)}): {it.last.text}</p>}
                    {it.notes && <p className="mt-0.5 text-xs italic text-muted">{it.notes}</p>}
                    <p className="mt-1 text-xs font-medium text-royal underline">How to do it</p>
                  </div>
                </button>
                <div className="border-t border-line px-3 pb-3 pt-2">
                  <div className="grid gap-1.5" style={{ gridTemplateColumns: `2rem repeat(${shown.length}, minmax(0, 1fr))` }}>
                    <span />
                    {shown.map((f) => <span key={f.key} className="text-center text-[11px] font-medium uppercase tracking-wide text-muted">{f.label}{f.unit ? ` (${f.unit})` : ''}</span>)}
                    {d.rows.map((r, i) => (
                      <RowInputs key={i} n={i + 1} row={r} fields={shown} placeholder={it.last?.rows[i]} onChange={(k, v) => setRow(it.id, i, k, v)} />
                    ))}
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-3 text-sm">
                    <button type="button" className="font-semibold text-royal" onClick={() => setDraft((x) => ({ ...x, [it.id]: { ...x[it.id], rows: [...x[it.id].rows, {}] } }))}>+ Set</button>
                    {d.rows.length > 1 && <button type="button" className="text-muted" onClick={() => setDraft((x) => ({ ...x, [it.id]: { ...x[it.id], rows: x[it.id].rows.slice(0, -1) } }))}>– Set</button>}
                    <label className="ml-auto flex items-center gap-2"><input type="checkbox" checked={d.done} onChange={(e) => setDraft((x) => ({ ...x, [it.id]: { ...x[it.id], done: e.target.checked } }))} /> Done</label>
                  </div>
                  <input className="field mt-2 !py-1.5 text-sm" maxLength={500} placeholder="Note for your coach (optional)" value={d.notes} onChange={(e) => setDraft((x) => ({ ...x, [it.id]: { ...x[it.id], notes: e.target.value } }))} />
                </div>
              </article>
            );
          })}
        </section>
      ))}
      <div className="card space-y-3 p-4">
        <div className="grid grid-cols-2 gap-3">
          <label className="text-sm font-medium">Session effort (RPE 0–10)<input type="number" min={0} max={10} step={0.5} className="field mt-1" value={rpe} onChange={(e) => setRpe(e.target.value)} /></label>
          <label className="text-sm font-medium">Minutes<input type="number" min={0} max={600} className="field mt-1" value={mins} onChange={(e) => setMins(e.target.value)} /></label>
        </div>
        <label className="block text-sm font-medium">How did it go?<textarea className="field mt-1" rows={2} maxLength={2000} value={notes} onChange={(e) => setNotes(e.target.value)} /></label>
        <button type="button" className="btn-primary w-full" disabled={busy} onClick={save}>{busy ? 'Saving…' : existing ? 'Update session' : 'Save session'}</button>
      </div>
      {openEx && <ExerciseSheet item={openEx} onClose={() => setOpenEx(null)} />}
    </div>
  );
}

function RowInputs({ n, row, fields, placeholder, onChange }: { n: number; row: ActualRow; fields: { key: string; label: string }[]; placeholder?: ActualRow; onChange: (k: string, v: string) => void }) {
  return (
    <>
      <span className="flex items-center justify-center text-sm font-semibold text-muted">{n}</span>
      {fields.map((f) => {
        const v = (row as Record<string, number | null | undefined>)[f.key];
        const ph = placeholder ? (placeholder as Record<string, number | null | undefined>)[f.key] : null;
        return <input key={f.key} type="number" inputMode="decimal" step="any" min={0} aria-label={`Set ${n} ${f.label}`} className="w-full rounded-lg border border-line px-2 py-2 text-center text-base" placeholder={ph != null ? String(ph) : ''} value={v ?? ''} onChange={(e) => onChange(f.key, e.target.value)} />;
      })}
    </>
  );
}

function ExerciseSheet({ item, onClose }: { item: ClientItem; onClose: () => void }) {
  const e = item.exercise;
  const images = e.media.filter((m) => m.kind === 'image');
  const videos = e.media.filter((m) => m.kind === 'video');
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-charcoal/60 sm:items-center" role="dialog" aria-modal="true" aria-label={e.name} onClick={onClose}>
      <div className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-t-2xl bg-white p-5 sm:rounded-2xl" onClick={(ev) => ev.stopPropagation()}>
        <div className="mb-3 flex items-start justify-between gap-3">
          <h3 className="text-2xl font-bold uppercase leading-tight">{e.name}</h3>
          <button type="button" className="rounded-full border border-line px-3 py-1 text-sm" onClick={onClose}>Close</button>
        </div>
        {images.length ? (
          <div className="grid grid-cols-2 gap-2">{images.map((m) => <img key={m.url} src={m.url} alt={`${e.name}${m.stage ? ` – ${m.stage}` : ''}`} className="aspect-square w-full rounded-lg object-cover" />)}</div>
        ) : (
          <ExerciseFigure illustration={e.illustration} category={e.category} name={e.name} className="overflow-hidden rounded-xl border border-line" />
        )}
        {videos.map((m) => <video key={m.url} src={m.url} controls playsInline preload="metadata" className="mt-2 w-full rounded-lg bg-charcoal" />)}
        <p className="mt-3 font-semibold text-royal">{item.rx}</p>
        {e.description && <p className="mt-2 text-sm">{e.description}</p>}
        {e.instructions.length > 0 && (
          <>
            <h4 className="mt-4 font-semibold">How to do it</h4>
            <ol className="mt-1 list-decimal space-y-1 pl-5 text-sm">{e.instructions.map((s, i) => <li key={i}>{s}</li>)}</ol>
          </>
        )}
        {e.cues.length > 0 && (
          <>
            <h4 className="mt-4 font-semibold">Coaching cues</h4>
            <ul className="mt-1 list-disc space-y-1 pl-5 text-sm">{e.cues.map((s, i) => <li key={i}>{s}</li>)}</ul>
          </>
        )}
        {e.equipment.length > 0 && <p className="mt-4 text-xs text-muted">Equipment: {e.equipment.join(', ')}</p>}
      </div>
    </div>
  );
}

function ActivityTab({ data, program, onSaved, onError }: { data: ClientTraining; program: ClientProgram; onSaved: (m: string) => void; onError: (m: string) => void }) {
  const [f, setF] = useState({ performed_on: data.today, kind: 'steps', steps: '', duration_min: '', distance_m: '', incline_pct: '', notes: '' });
  const [busy, setBusy] = useState(false);
  const todays = data.activities.filter((a) => a.performed_on === data.today);
  async function save() {
    setBusy(true);
    try {
      const n = (v: string) => (v === '' ? null : Number(v));
      await send('/api/members/training/activities', 'POST', { performed_on: f.performed_on, kind: f.kind, steps: n(f.steps), duration_min: n(f.duration_min), distance_m: n(f.distance_m), incline_pct: n(f.incline_pct), notes: f.notes || null });
      setF({ ...f, steps: '', duration_min: '', distance_m: '', incline_pct: '', notes: '' });
      onSaved('Activity saved');
    } catch (e) {
      onError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="space-y-4">
      {program.activities.length > 0 && (
        <div className="card p-4">
          <h3 className="font-bold uppercase">Targets</h3>
          <ul className="mt-2 space-y-1 text-sm">
            {program.activities.map((a) => {
              const done = a.per === 'day' ? todays.filter((x) => x.kind === a.kind) : data.activities.filter((x) => x.kind === a.kind && x.performed_on > addDaysLocal(data.today, -7));
              const summary = a.kind === 'steps' ? done.reduce((t, x) => t + (x.steps ?? 0), 0).toLocaleString('en-AU') + ' steps' : `${done.reduce((t, x) => t + (x.duration_min ?? 0), 0)} min`;
              return (
                <li key={a.id} className="flex justify-between gap-3">
                  <span><span className="font-medium">{a.label}</span> – {a.target}{a.optional ? ' (optional)' : ''}</span>
                  <span className="shrink-0 text-muted">{a.per === 'day' ? 'today' : 'last 7 days'}: {summary}</span>
                </li>
              );
            })}
          </ul>
        </div>
      )}
      <div className="card space-y-3 p-4">
        <h3 className="font-bold uppercase">Log activity</h3>
        <div className="grid grid-cols-2 gap-3">
          <label className="text-sm font-medium">What<select className="field mt-1" value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}>{Object.entries(KIND_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
          <label className="text-sm font-medium">Date<input type="date" className="field mt-1" max={data.today} value={f.performed_on} onChange={(e) => setF({ ...f, performed_on: e.target.value })} /></label>
          {f.kind === 'steps' ? (
            <label className="col-span-2 text-sm font-medium">Steps<input type="number" inputMode="numeric" className="field mt-1" value={f.steps} onChange={(e) => setF({ ...f, steps: e.target.value })} /></label>
          ) : (
            <>
              <label className="text-sm font-medium">Minutes<input type="number" inputMode="numeric" className="field mt-1" value={f.duration_min} onChange={(e) => setF({ ...f, duration_min: e.target.value })} /></label>
              <label className="text-sm font-medium">Distance (m)<input type="number" inputMode="numeric" className="field mt-1" value={f.distance_m} onChange={(e) => setF({ ...f, distance_m: e.target.value })} /></label>
              {f.kind === 'treadmill' && <label className="text-sm font-medium">Incline (%)<input type="number" inputMode="decimal" className="field mt-1" value={f.incline_pct} onChange={(e) => setF({ ...f, incline_pct: e.target.value })} /></label>}
            </>
          )}
        </div>
        <button type="button" className="btn-primary w-full" disabled={busy} onClick={save}>{busy ? 'Saving…' : 'Save activity'}</button>
      </div>
      <ActivityList items={data.activities} />
    </div>
  );
}

const addDaysLocal = (d: string, n: number) => {
  const t = new Date(`${d}T00:00:00Z`);
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
};

function ActivityList({ items }: { items: ActivityLog[] }) {
  if (!items.length) return null;
  return (
    <div className="card p-4">
      <h3 className="font-bold uppercase">Recent activity</h3>
      <ul className="mt-2 divide-y divide-line text-sm">
        {items.slice(0, 20).map((a) => (
          <li key={a.id} className="flex justify-between py-1.5"><span>{niceDate(a.performed_on)} · {KIND_LABEL[a.kind]}</span><span className="text-muted">{[a.steps != null && `${a.steps.toLocaleString('en-AU')} steps`, a.duration_min != null && `${a.duration_min} min`, a.distance_m != null && `${a.distance_m} m`, a.incline_pct != null && `${a.incline_pct}% incline`].filter(Boolean).join(' · ')}</span></li>
        ))}
      </ul>
    </div>
  );
}

function ProgressTab({ data, onSaved, onError }: { data: ClientTraining; onSaved: (m: string) => void; onError: (m: string) => void }) {
  const [m, setM] = useState<Record<string, string>>({ measured_on: data.today });
  const [busy, setBusy] = useState(false);
  const n = data.nutrition;
  async function save() {
    setBusy(true);
    try {
      const body = Object.fromEntries(Object.entries(m).filter(([, v]) => v !== '').map(([k, v]) => [k, k === 'measured_on' ? v : Number(v)]));
      await send('/api/members/training/measurements', 'POST', body);
      setM({ measured_on: data.today });
      onSaved('Measurements saved');
    } catch (e) {
      onError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="space-y-4">
      <div className="card p-4">
        <h3 className="font-bold uppercase">Daily nutrition targets</h3>
        {n ? (
          <div className="mt-3 grid grid-cols-2 gap-2 text-center sm:grid-cols-4">
            {[['Calories', n.calories, 'kcal'], ['Protein', n.protein_g, 'g'], ['Carbs', n.carbs_g, 'g'], ['Fat', n.fat_g, 'g']].map(([l, v, u]) => (
              <div key={String(l)} className="rounded-lg bg-mist p-3"><p className="text-xs uppercase tracking-wide text-muted">{l}</p><p className="text-xl font-bold">{v != null ? `${Number(v).toLocaleString('en-AU')}` : '–'}<span className="text-sm font-normal text-muted"> {v != null ? u : ''}</span></p></div>
            ))}
          </div>
        ) : (
          <p className="mt-2 text-sm text-muted">Your coach hasn’t set nutrition targets.</p>
        )}
        {n?.notes && <p className="mt-2 text-sm text-muted">{n.notes}</p>}
      </div>
      <div className="card space-y-3 p-4">
        <h3 className="font-bold uppercase">Measurements</h3>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          <label className="text-xs text-muted">Date<input type="date" className="field mt-0.5 !py-1.5" max={data.today} value={m.measured_on} onChange={(e) => setM({ ...m, measured_on: e.target.value })} /></label>
          {MEASUREMENT_FIELDS.map((k) => <label key={k} className="text-xs text-muted">{MLABEL[k]}<input type="number" inputMode="decimal" step="0.1" className="field mt-0.5 !py-1.5" value={m[k] ?? ''} onChange={(e) => setM({ ...m, [k]: e.target.value })} /></label>)}
        </div>
        <p className="text-xs text-muted">Only fill in what you measured.</p>
        <button type="button" className="btn-primary w-full" disabled={busy || !MEASUREMENT_FIELDS.some((k) => m[k])} onClick={save}>{busy ? 'Saving…' : 'Save measurements'}</button>
        {data.measurements.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-xs">
              <thead className="text-left text-muted"><tr><th className="py-1 pr-2">Date</th>{MEASUREMENT_FIELDS.map((k) => <th key={k} className="py-1 pr-2">{MLABEL[k].replace(/ \(.*\)/, '')}</th>)}</tr></thead>
              <tbody>{data.measurements.map((x) => <tr key={x.id} className="border-t border-line"><td className="py-1 pr-2">{niceDate(x.measured_on)}</td>{MEASUREMENT_FIELDS.map((k) => <td key={k} className="py-1 pr-2 tabular-nums">{x[k] ?? '–'}</td>)}</tr>)}</tbody>
            </table>
          </div>
        )}
      </div>
      <History logs={data.logs} />
    </div>
  );
}

function History({ logs }: { logs: WorkoutLog[] }) {
  const [open, setOpen] = useState<string | null>(null);
  if (!logs.length) return null;
  return (
    <div className="card p-4">
      <h3 className="font-bold uppercase">Your sessions</h3>
      <ul className="mt-2 divide-y divide-line text-sm">
        {logs.map((l) => (
          <li key={l.id}>
            <button type="button" className="flex w-full justify-between py-2 text-left" onClick={() => setOpen(open === l.id ? null : l.id)}>
              <span className="font-medium">{niceDate(l.performed_on)} · {l.title}</span>
              <span className="text-muted">{(l.entries as LogEntry[]).filter((e) => e.done).length} done</span>
            </button>
            {open === l.id && (
              <ul className="mb-2 space-y-1 rounded-lg bg-mist p-3">
                {(l.entries as LogEntry[]).map((e) => (
                  <li key={e.item_id}>
                    <span className="font-medium">{e.name}</span> <span className="text-muted">({describePrescribed(e)})</span>: {e.done ? describeActual(e.category, e.rows) || 'done' : 'skipped'}
                  </li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

export type { ClientDay };
