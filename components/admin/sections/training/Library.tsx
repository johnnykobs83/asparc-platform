'use client';

import { useEffect, useMemo, useState } from 'react';
import { ExerciseFigure } from '@/components/training/ExerciseFigure';
import { EXERCISE_CATEGORIES, EXERCISE_CATEGORY_LABELS, type Exercise, type ExerciseCategory, type ExerciseMedia } from '@/lib/db/types';
import { CATEGORY_FIELDS, describePrescription, PRESCRIPTION_FIELDS, type Prescription, type PrescriptionKey } from '@/lib/training/prescription';
import { ApiError, api, useApi } from '../../api';
import { Badge, Button, Drawer, Empty, ErrorNote, Loading, Notice, Panel, Select, useToast } from '../../ui';

export interface ExerciseView extends Exercise {
  media_urls: (ExerciseMedia & { url: string | null })[];
}

const errText = (e: unknown) => (e instanceof ApiError ? e.message : e instanceof Error ? e.message : String(e));

/** The picture for an exercise: the coach's first photo, else the ASPARC illustration. */
export function ExerciseThumb({ e, frame = 'both', className = '' }: { e: ExerciseView; frame?: 'start' | 'finish' | 'both'; className?: string }) {
  const photo = e.media_urls.find((m) => m.kind === 'image' && m.url);
  if (photo) return <img src={photo.url!} alt={`${e.name}${photo.stage ? ` – ${photo.stage} position` : ''}`} className={`aspect-[2/1] w-full rounded-lg object-cover ${className}`} loading="lazy" />;
  return <ExerciseFigure illustration={e.illustration} category={e.category} frame={frame} name={e.name} className={`overflow-hidden rounded-lg ${className}`} />;
}

/** Everything about an exercise, for the coach's preview and the client's view while training. */
export function ExerciseDetail({ e }: { e: ExerciseView }) {
  const images = e.media_urls.filter((m) => m.kind === 'image' && m.url);
  const videos = e.media_urls.filter((m) => m.kind === 'video' && m.url);
  const order = { start: 0, mid: 1, finish: 2 } as const;
  return (
    <div className="space-y-4 text-sm">
      {images.length ? (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {[...images].sort((a, b) => (order[a.stage ?? 'mid'] ?? 1) - (order[b.stage ?? 'mid'] ?? 1)).map((m) => (
            <figure key={m.path}>
              <img src={m.url!} alt={`${e.name}${m.stage ? ` – ${m.stage}` : ''}`} className="aspect-square w-full rounded-lg object-cover" />
              {(m.stage || m.caption) && <figcaption className="mt-1 text-xs capitalize text-muted">{[m.stage, m.caption].filter(Boolean).join(' · ')}</figcaption>}
            </figure>
          ))}
        </div>
      ) : (
        <ExerciseFigure illustration={e.illustration} category={e.category} name={e.name} className="overflow-hidden rounded-xl border border-line" />
      )}
      {videos.map((m) => (
        <video key={m.path} src={m.url!} controls playsInline preload="metadata" className="w-full rounded-lg bg-charcoal" />
      ))}
      <div className="flex flex-wrap gap-1.5">
        <Badge tone="blue">{EXERCISE_CATEGORY_LABELS[e.category]}</Badge>
        {e.subtype && <Badge>{e.subtype}</Badge>}
        {e.primary_muscle && <Badge tone="sky">{e.primary_muscle}</Badge>}
        {e.secondary_muscles.map((m) => (
          <Badge key={m}>{m}</Badge>
        ))}
      </div>
      {e.equipment.length > 0 && <p className="text-muted">Equipment: {e.equipment.join(', ')}</p>}
      {e.description && <p>{e.description}</p>}
      {e.instructions.length > 0 && (
        <div>
          <h4 className="mb-1 font-semibold">How to do it</h4>
          <ol className="list-decimal space-y-1 pl-5">
            {e.instructions.map((s, i) => (
              <li key={i}>{s}</li>
            ))}
          </ol>
        </div>
      )}
      {e.cues.length > 0 && (
        <div>
          <h4 className="mb-1 font-semibold">Coaching cues</h4>
          <ul className="list-disc space-y-1 pl-5">
            {e.cues.map((s, i) => (
              <li key={i}>{s}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

/** The visual exercise library: filter by type, muscle and equipment; preview, edit, add your own. */
export function LibraryTab({ canManage }: { canManage: boolean }) {
  const [archived, setArchived] = useState(false);
  const { data, error, loading, reload } = useApi<{ exercises: ExerciseView[] }>(`/api/admin/training/exercises${archived ? '?archived=1' : ''}`);
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('all');
  const [muscle, setMuscle] = useState('all');
  const [equip, setEquip] = useState('all');
  const [open, setOpen] = useState<ExerciseView | null>(null);
  const [creating, setCreating] = useState(false);
  const { toast, toastNode } = useToast();

  const all = data?.exercises ?? [];
  const muscles = useMemo(() => [...new Set(all.flatMap((e) => [e.primary_muscle, ...e.secondary_muscles]).filter(Boolean) as string[])].sort(), [all]);
  const equipment = useMemo(() => [...new Set(all.flatMap((e) => e.equipment))].sort(), [all]);
  const shown = all.filter(
    (e) =>
      (cat === 'all' || e.category === cat) &&
      (muscle === 'all' || e.primary_muscle === muscle || e.secondary_muscles.includes(muscle)) &&
      (equip === 'all' || e.equipment.includes(equip)) &&
      (!q || `${e.name} ${e.subtype ?? ''} ${e.primary_muscle ?? ''}`.toLowerCase().includes(q.toLowerCase())),
  );

  return (
    <Panel
      title={<span>Exercise library {data && <span className="font-normal text-muted">· {all.length}</span>}</span>}
      actions={<Button size="sm" onClick={() => setCreating(true)}>New exercise</Button>}
    >
      {toastNode}
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <label className="text-sm">
          <span className="block text-xs text-muted">Search</span>
          <input className="mt-1 w-56 rounded-md border border-line px-3 py-1.5" placeholder="Name, type or muscle" value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
        <Select label="Type" value={cat} onChange={setCat} options={[['all', 'All types'], ...EXERCISE_CATEGORIES.map((c) => [c, EXERCISE_CATEGORY_LABELS[c]] as [string, string])]} />
        <Select label="Muscle" value={muscle} onChange={setMuscle} options={[['all', 'All muscles'], ...muscles.map((m) => [m, m] as [string, string])]} />
        <Select label="Equipment" value={equip} onChange={setEquip} options={[['all', 'Any equipment'], ...equipment.map((m) => [m, m] as [string, string])]} />
        <label className="flex items-center gap-2 pb-1.5 text-sm">
          <input type="checkbox" checked={archived} onChange={(e) => setArchived(e.target.checked)} /> Show archived
        </label>
      </div>
      {error && <ErrorNote message={error} />}
      {loading && !data && <Loading />}
      {data && shown.length === 0 && <Empty title="No exercises match">Try another filter, or add your own exercise.</Empty>}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {shown.map((e) => (
          <button key={e.id} type="button" onClick={() => setOpen(e)} className={`group rounded-xl border border-line bg-white p-2 text-left transition hover:border-royal hover:shadow-sm ${e.archived ? 'opacity-60' : ''}`}>
            <ExerciseThumb e={e} />
            <div className="px-1 pb-1 pt-2">
              <p className="font-semibold leading-tight group-hover:text-royal">{e.name}</p>
              <p className="mt-0.5 text-xs text-muted">{[e.primary_muscle, e.equipment[0]].filter(Boolean).join(' · ') || EXERCISE_CATEGORY_LABELS[e.category]}</p>
              <div className="mt-1.5 flex flex-wrap gap-1">
                <Badge tone="blue">{EXERCISE_CATEGORY_LABELS[e.category]}</Badge>
                {e.is_custom && <Badge tone="amber">Custom</Badge>}
                {e.archived && <Badge>Archived</Badge>}
              </div>
            </div>
          </button>
        ))}
      </div>
      {open && (
        <ExerciseDrawer
          key={open.id}
          exercise={open}
          canManage={canManage}
          onClose={() => setOpen(null)}
          onSaved={async (e, msg) => {
            toast(msg);
            setOpen(e);
            await reload();
          }}
        />
      )}
      {creating && (
        <ExerciseDrawer
          exercise={null}
          canManage={canManage}
          onClose={() => setCreating(false)}
          onSaved={async (e, msg) => {
            toast(msg);
            setCreating(false);
            setOpen(e);
            await reload();
          }}
        />
      )}
    </Panel>
  );
}

interface Form {
  name: string;
  category: ExerciseCategory;
  subtype: string;
  primary_muscle: string;
  secondary: string;
  equipment: string;
  description: string;
  instructions: string;
  cues: string;
  defaults: Prescription;
}
const toForm = (e: ExerciseView | null): Form => ({
  name: e?.name ?? '',
  category: e?.category ?? 'resistance',
  subtype: e?.subtype ?? '',
  primary_muscle: e?.primary_muscle ?? '',
  secondary: e?.secondary_muscles.join(', ') ?? '',
  equipment: e?.equipment.join(', ') ?? '',
  description: e?.description ?? '',
  instructions: e?.instructions.join('\n') ?? '',
  cues: e?.cues.join('\n') ?? '',
  defaults: (e?.defaults as Prescription) ?? {},
});
const splitList = (s: string, sep: RegExp) => s.split(sep).map((x) => x.trim()).filter(Boolean);

/** Typed prescription fields for a category (used here for defaults and in the Block Builder). */
export function PrescriptionFields({ category, value, onChange }: { category: ExerciseCategory; value: Prescription; onChange: (p: Prescription) => void }) {
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
      {CATEGORY_FIELDS[category].map((k: PrescriptionKey) => {
        const def = PRESCRIPTION_FIELDS[k];
        const label = (
          <span className="block text-xs text-muted">
            {def.label}
            {'unit' in def && def.unit ? ` (${def.unit})` : ''}
          </span>
        );
        if ('choices' in def && def.choices)
          return (
            <label key={k} className="text-sm">
              {label}
              <select className="mt-0.5 w-full rounded-md border border-line px-2 py-1.5" value={value[k] ?? ''} onChange={(e) => onChange({ ...value, [k]: e.target.value || undefined })}>
                <option value="">–</option>
                {def.choices.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </label>
          );
        return (
          <label key={k} className="text-sm">
            {label}
            <input className="mt-0.5 w-full rounded-md border border-line px-2 py-1.5" maxLength={60} placeholder={'placeholder' in def ? def.placeholder : ''} value={value[k] ?? ''} onChange={(e) => onChange({ ...value, [k]: e.target.value })} />
          </label>
        );
      })}
    </div>
  );
}

function ExerciseDrawer({ exercise, canManage, onClose, onSaved }: { exercise: ExerciseView | null; canManage: boolean; onClose: () => void; onSaved: (e: ExerciseView, msg: string) => void }) {
  const [editing, setEditing] = useState(!exercise);
  const [f, setF] = useState<Form>(toForm(exercise));
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [stage, setStage] = useState<'start' | 'mid' | 'finish' | ''>('');
  useEffect(() => setF(toForm(exercise)), [exercise]);

  async function save() {
    setBusy(true);
    setErr(null);
    const body = {
      name: f.name,
      category: f.category,
      subtype: f.subtype || null,
      primary_muscle: f.primary_muscle || null,
      secondary_muscles: splitList(f.secondary, /,/),
      equipment: splitList(f.equipment, /,/),
      description: f.description || null,
      instructions: splitList(f.instructions, /\n/),
      cues: splitList(f.cues, /\n/),
      defaults: f.defaults,
    };
    try {
      const r = exercise
        ? await api<{ exercise: ExerciseView }>(`/api/admin/training/exercises/${exercise.id}`, { method: 'PATCH', body })
        : await api<{ exercise: ExerciseView }>('/api/admin/training/exercises', { body });
      setEditing(false);
      onSaved(r.exercise, exercise ? 'Saved' : 'Exercise added to the library');
    } catch (e) {
      const fields = e instanceof ApiError ? e.fields : undefined;
      setErr(fields && Object.keys(fields).length ? Object.values(fields).join(' ') : errText(e));
    } finally {
      setBusy(false);
    }
  }

  async function upload(file: File) {
    if (!exercise) return;
    setBusy(true);
    setErr(null);
    try {
      const r = await api<{ path: string; kind: 'image' | 'video'; upload: { url: string; headers: Record<string, string> } }>(`/api/admin/training/exercises/${exercise.id}/media`, { body: { content_type: file.type } });
      const form = new FormData();
      form.append('cacheControl', '3600');
      form.append('', file);
      const res = await fetch(r.upload.url, { method: 'PUT', headers: r.upload.headers, body: form, credentials: r.upload.url.startsWith('/') ? 'same-origin' : 'omit' });
      if (!res.ok) throw new Error(`Upload failed (${res.status})`);
      const media = [...exercise.media, { kind: r.kind, path: r.path, stage: stage || null, caption: null }];
      const saved = await api<{ exercise: ExerciseView }>(`/api/admin/training/exercises/${exercise.id}`, { method: 'PATCH', body: { media } });
      onSaved(saved.exercise, r.kind === 'video' ? 'Video added' : 'Photo added');
    } catch (e) {
      setErr(errText(e));
    } finally {
      setBusy(false);
    }
  }

  async function removeMedia(path: string) {
    if (!exercise || !window.confirm('Remove this photo or video?')) return;
    try {
      const saved = await api<{ exercise: ExerciseView }>(`/api/admin/training/exercises/${exercise.id}`, { method: 'PATCH', body: { media: exercise.media.filter((m) => m.path !== path) } });
      onSaved(saved.exercise, 'Removed');
    } catch (e) {
      setErr(errText(e));
    }
  }

  async function toggleArchive() {
    if (!exercise) return;
    if (!exercise.archived && !window.confirm(`Archive "${exercise.name}"? It disappears from the library and can't be added to new sessions. Programs that already use it keep working.`)) return;
    try {
      const saved = await api<{ exercise: ExerciseView }>(`/api/admin/training/exercises/${exercise.id}`, { method: 'PATCH', body: { archived: !exercise.archived } });
      onSaved(saved.exercise, saved.exercise.archived ? 'Archived' : 'Restored');
    } catch (e) {
      setErr(errText(e));
    }
  }

  const input = 'mt-1 w-full rounded-md border border-line px-3 py-2 text-sm';
  return (
    <Drawer open onClose={onClose} title={exercise ? exercise.name : 'New exercise'} wide>
      {err && <ErrorNote message={err} />}
      {!editing && exercise && (
        <div className="space-y-5">
          <ExerciseDetail e={exercise} />
          {Object.keys(exercise.defaults).length > 0 && (
            <p className="rounded-lg bg-mist px-3 py-2 text-sm">
              <span className="font-semibold">Default prescription:</span> {describePrescription(exercise.category, exercise.defaults as Prescription)}
            </p>
          )}
          <fieldset className="rounded-lg border border-line p-3 text-sm">
            <legend className="px-1 font-medium">Photos and videos</legend>
            {exercise.media_urls.length > 0 && (
              <ul className="mb-3 space-y-1">
                {exercise.media_urls.map((m) => (
                  <li key={m.path} className="flex items-center justify-between gap-2">
                    <span className="capitalize">
                      {m.kind}
                      {m.stage ? ` · ${m.stage}` : ''}
                    </span>
                    <button type="button" className="text-xs text-danger underline" onClick={() => removeMedia(m.path)}>
                      Remove
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <div className="flex flex-wrap items-end gap-2">
              <label className="text-xs">
                <span className="block text-muted">Position shown</span>
                <select className="mt-0.5 rounded-md border border-line px-2 py-1.5 text-sm" value={stage} onChange={(e) => setStage(e.target.value as typeof stage)}>
                  <option value="">–</option>
                  <option value="start">Start</option>
                  <option value="mid">Movement</option>
                  <option value="finish">Finish</option>
                </select>
              </label>
              <input type="file" accept="image/jpeg,image/png,image/webp,video/mp4,video/quicktime,video/webm" disabled={busy} onChange={(e) => e.target.files?.[0] && void upload(e.target.files[0])} className="text-xs" />
            </div>
            <p className="mt-2 text-xs text-muted">{busy ? 'Uploading…' : 'Your own photos or videos only (or ones you have permission to use). Stored privately. Photos replace the illustration on cards.'}</p>
          </fieldset>
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => setEditing(true)}>Edit</Button>
            {(canManage || exercise.is_custom) && (
              <Button variant="secondary" onClick={toggleArchive}>
                {exercise.archived ? 'Restore' : 'Archive'}
              </Button>
            )}
          </div>
        </div>
      )}
      {editing && (
        <div className="space-y-4 text-sm">
          {!exercise && <Notice>Your exercise is saved into the ASPARC library so you and the other coaches can use it in any session.</Notice>}
          <label className="block font-medium">
            Name
            <input className={input} maxLength={120} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block font-medium">
              Type
              <select className={input} value={f.category} onChange={(e) => setF({ ...f, category: e.target.value as ExerciseCategory })}>
                {EXERCISE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {EXERCISE_CATEGORY_LABELS[c]}
                  </option>
                ))}
              </select>
            </label>
            <label className="block font-medium">
              Sub-type <span className="font-normal text-muted">(e.g. Press, Sprint intervals)</span>
              <input className={input} maxLength={60} value={f.subtype} onChange={(e) => setF({ ...f, subtype: e.target.value })} />
            </label>
            <label className="block font-medium">
              Main muscle
              <input className={input} maxLength={60} value={f.primary_muscle} onChange={(e) => setF({ ...f, primary_muscle: e.target.value })} />
            </label>
            <label className="block font-medium">
              Other muscles <span className="font-normal text-muted">(comma separated)</span>
              <input className={input} value={f.secondary} onChange={(e) => setF({ ...f, secondary: e.target.value })} />
            </label>
          </div>
          <label className="block font-medium">
            Equipment <span className="font-normal text-muted">(comma separated)</span>
            <input className={input} value={f.equipment} onChange={(e) => setF({ ...f, equipment: e.target.value })} />
          </label>
          <label className="block font-medium">
            Description
            <textarea className={input} rows={2} maxLength={1000} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} />
          </label>
          <label className="block font-medium">
            Instructions <span className="font-normal text-muted">(one step per line)</span>
            <textarea className={input} rows={4} value={f.instructions} onChange={(e) => setF({ ...f, instructions: e.target.value })} />
          </label>
          <label className="block font-medium">
            Coaching cues <span className="font-normal text-muted">(one per line)</span>
            <textarea className={input} rows={3} value={f.cues} onChange={(e) => setF({ ...f, cues: e.target.value })} />
          </label>
          <div>
            <p className="mb-1 font-medium">Default prescription <span className="font-normal text-muted">(pre-filled when added to a session)</span></p>
            <PrescriptionFields category={f.category} value={f.defaults} onChange={(defaults) => setF({ ...f, defaults })} />
          </div>
          <div className="flex gap-2">
            <Button onClick={save} disabled={busy || f.name.trim().length < 2}>
              {busy ? 'Saving…' : exercise ? 'Save' : 'Add to library'}
            </Button>
            <Button variant="secondary" onClick={() => (exercise ? setEditing(false) : onClose())}>
              Cancel
            </Button>
          </div>
        </div>
      )}
    </Drawer>
  );
}
