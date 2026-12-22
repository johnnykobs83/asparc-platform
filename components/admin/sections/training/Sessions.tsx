'use client';

import { useMemo, useState } from 'react';
import type { TrainingSession } from '@/lib/db/types';
import { describePrescription, type Block, type Prescription } from '@/lib/training/prescription';
import { ApiError, api, useApi } from '../../api';
import { Button, Empty, ErrorNote, Loading, Panel, useToast } from '../../ui';
import { BlockEditor } from './BlockEditor';
import { AssignDrawer } from './Programs';
import type { ExerciseView } from './Library';

const errText = (e: unknown) => (e instanceof ApiError ? e.message : e instanceof Error ? e.message : String(e));
export const sessionMinutes = (blocks: Block[]) => blocks.reduce((s, b) => s + (b.duration_min ?? 0), 0);

/** The library as a lookup, shared by the builder screens. */
export function useExerciseMap() {
  const lib = useApi<{ exercises: ExerciseView[] }>('/api/admin/training/exercises?archived=1');
  const map = useMemo(() => new Map((lib.data?.exercises ?? []).map((e) => [e.id, e])), [lib.data]);
  return { map, loading: lib.loading, error: lib.error };
}

/** Saved session templates, and the Training Block Builder to make or edit one. */
export function SessionsTab({ onAssigned }: { onAssigned?: () => void }) {
  const { data, error, loading, reload } = useApi<{ sessions: TrainingSession[] }>('/api/admin/training/sessions');
  const lib = useExerciseMap();
  const [editing, setEditing] = useState<TrainingSession | 'new' | null>(null);
  const [assigning, setAssigning] = useState<TrainingSession | null>(null);
  const { toast, toastNode } = useToast();

  if (editing)
    return (
      <SessionEditor
        session={editing === 'new' ? null : editing}
        exercises={lib.map}
        onClose={() => setEditing(null)}
        onSaved={async (s, msg) => {
          toast(msg);
          setEditing(s);
          await reload();
        }}
        onArchived={async () => {
          toast('Session archived');
          setEditing(null);
          await reload();
        }}
      />
    );

  return (
    <Panel title="Session templates" actions={<Button size="sm" onClick={() => setEditing('new')}>New session</Button>}>
      {toastNode}
      {(error || lib.error) && <ErrorNote message={(error || lib.error)!} />}
      {(loading || lib.loading) && !data && <Loading />}
      {data && data.sessions.length === 0 && <Empty title="No sessions yet">Build a session from blocks – e.g. Warm-up, Acceleration, Conditioning – and save it as a template to reuse in programs.</Empty>}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {data?.sessions.map((s) => {
          const blocks = s.blocks as Block[];
          const n = blocks.reduce((t, b) => t + b.items.length, 0);
          const mins = sessionMinutes(blocks);
          return (
            <div key={s.id} className="rounded-xl border border-line bg-white p-4">
              <button type="button" onClick={() => setEditing(s)} className="w-full text-left">
                <p className="font-semibold hover:text-royal">{s.name}</p>
                <p className="mt-1 text-xs text-muted">
                  {blocks.length} block{blocks.length === 1 ? '' : 's'} · {n} exercise{n === 1 ? '' : 's'}
                  {mins ? ` · ${mins} min` : ''}
                </p>
                <p className="mt-2 line-clamp-2 text-sm text-muted">{blocks.map((b) => b.name).join(' → ')}</p>
              </button>
              <div className="mt-3 flex gap-2">
                <Button size="sm" variant="secondary" onClick={() => setEditing(s)}>Open</Button>
                <Button size="sm" variant="secondary" onClick={() => setAssigning(s)}>Assign</Button>
              </div>
            </div>
          );
        })}
      </div>
      {assigning && (
        <AssignDrawer
          session={assigning}
          onClose={() => setAssigning(null)}
          onDone={(msg) => {
            setAssigning(null);
            toast(msg);
            onAssigned?.();
          }}
        />
      )}
    </Panel>
  );
}

function SessionEditor({ session, exercises, onClose, onSaved, onArchived }: { session: TrainingSession | null; exercises: Map<string, ExerciseView>; onClose: () => void; onSaved: (s: TrainingSession, msg: string) => void; onArchived: () => void }) {
  const [name, setName] = useState(session?.name ?? '');
  const [description, setDescription] = useState(session?.description ?? '');
  const [blocks, setBlocks] = useState<Block[]>((session?.blocks as Block[]) ?? []);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState(false);
  const [dirty, setDirty] = useState(false);
  const change = (b: Block[]) => {
    setBlocks(b);
    setDirty(true);
  };

  async function save(asNew = false) {
    setBusy(true);
    setErr(null);
    try {
      const body = { name, description: description || null, blocks: blocks.map((b) => ({ ...b, instructions: b.instructions || null })) };
      let r: { session: TrainingSession };
      if (session && !asNew) r = await api(`/api/admin/training/sessions/${session.id}`, { method: 'PATCH', body });
      else r = await api('/api/admin/training/sessions', { body: asNew && session ? { ...body, name: name === session.name ? `${name} (copy)` : name } : body });
      setDirty(false);
      onSaved(r.session, asNew ? 'Saved as a new template' : 'Session saved');
    } catch (e) {
      const fields = e instanceof ApiError ? e.fields : undefined;
      setErr(fields && Object.keys(fields).length ? Object.values(fields).join(' ') : errText(e));
    } finally {
      setBusy(false);
    }
  }
  async function archive() {
    if (!session || !window.confirm(`Archive "${session.name}"? Programs that already use it keep their copy.`)) return;
    try {
      await api(`/api/admin/training/sessions/${session.id}`, { method: 'PATCH', body: { archived: true } });
      onArchived();
    } catch (e) {
      setErr(errText(e));
    }
  }

  const mins = sessionMinutes(blocks);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button type="button" className="text-sm text-royal underline" onClick={() => (!dirty || window.confirm('Leave without saving your changes?')) && onClose()}>
          ← All sessions
        </button>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" onClick={() => setPreview(!preview)}>{preview ? 'Edit' : 'Preview'}</Button>
          {session && <Button variant="secondary" size="sm" disabled={busy || name.trim().length < 2} onClick={() => save(true)}>Save as new template</Button>}
          <Button size="sm" disabled={busy || name.trim().length < 2} onClick={() => save()}>{busy ? 'Saving…' : 'Save session'}</Button>
        </div>
      </div>
      {err && <ErrorNote message={err} />}
      <Panel>
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="text-sm font-medium sm:col-span-2">
            Session name
            <input className="mt-1 w-full rounded-md border border-line px-3 py-2" maxLength={160} placeholder="e.g. Football speed and conditioning" value={name} onChange={(e) => { setName(e.target.value); setDirty(true); }} />
          </label>
          <div className="text-sm">
            <span className="font-medium">Total time</span>
            <p className="mt-2 text-muted">{mins ? `${mins} min (sum of block times)` : 'Set block times to see the total'}</p>
          </div>
          <label className="text-sm font-medium sm:col-span-3">
            Description / coaching notes
            <textarea className="mt-1 w-full rounded-md border border-line px-3 py-2" rows={2} maxLength={2000} value={description} onChange={(e) => { setDescription(e.target.value); setDirty(true); }} />
          </label>
        </div>
      </Panel>
      {preview ? <SessionPreview name={name} blocks={blocks} exercises={exercises} /> : <BlockEditor blocks={blocks} onChange={change} exercises={exercises} />}
      {session && (
        <div className="pt-2">
          <Button variant="ghost" size="sm" className="text-danger" onClick={archive}>Archive this session</Button>
        </div>
      )}
    </div>
  );
}

/** What the session looks like as a sheet. */
export function SessionPreview({ name, blocks, exercises }: { name: string; blocks: Block[]; exercises: Map<string, ExerciseView> }) {
  return (
    <Panel title={<span className="uppercase">Session: {name || 'Untitled'}</span>}>
      <div className="space-y-4 text-sm">
        {blocks.map((b, i) => (
          <div key={b.id}>
            <h4 className="font-bold uppercase text-royal">
              Block {i + 1} — {b.name}
              {b.duration_min ? <span className="font-normal normal-case text-muted"> · {b.duration_min} min</span> : null}
            </h4>
            {b.instructions && <p className="mt-0.5 italic text-muted">{b.instructions}</p>}
            <ul className="mt-1 list-disc space-y-0.5 pl-5">
              {b.items.map((it) => {
                const e = exercises.get(it.exercise_id);
                if (!e) return null;
                const rx = describePrescription(e.category, it.prescription as Prescription);
                return (
                  <li key={it.id}>
                    <span className="font-medium">{e.name}</span>
                    {rx ? ` — ${rx}` : ''}
                    {it.notes ? <span className="text-muted"> ({it.notes})</span> : null}
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
        {blocks.length === 0 && <p className="text-muted">No blocks yet.</p>}
      </div>
    </Panel>
  );
}
