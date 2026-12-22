'use client';

import { useMemo, useState } from 'react';
import { EXERCISE_CATEGORIES, EXERCISE_CATEGORY_LABELS } from '@/lib/db/types';
import { describePrescription, forCategory, newId, type Block, type BlockItem, type Prescription } from '@/lib/training/prescription';
import { Badge, Button, Drawer, Select } from '../../ui';
import { ExerciseDetail, ExerciseThumb, PrescriptionFields, type ExerciseView } from './Library';

const move = <T,>(list: T[], i: number, d: -1 | 1): T[] => {
  const j = i + d;
  if (j < 0 || j >= list.length) return list;
  const copy = [...list];
  [copy[i], copy[j]] = [copy[j], copy[i]];
  return copy;
};

export const BLOCK_SUGGESTIONS = ['Warm-up', 'Activation', 'Acceleration', 'Maximum velocity', 'Strength', 'Hypertrophy', 'Plyometrics', 'Conditioning', 'Core', 'Recovery'];

/**
 * Training Block Builder: unlimited named blocks, each with a duration, coaching
 * instructions and ordered exercises with typed prescriptions. Reorder, duplicate and
 * remove blocks and exercises.
 */
export function BlockEditor({ blocks, onChange, exercises }: { blocks: Block[]; onChange: (b: Block[]) => void; exercises: Map<string, ExerciseView> }) {
  const [picking, setPicking] = useState<string | null>(null);
  const [openItem, setOpenItem] = useState<string | null>(null);
  const setBlock = (i: number, b: Partial<Block>) => onChange(blocks.map((x, k) => (k === i ? { ...x, ...b } : x)));
  const setItem = (bi: number, ii: number, it: Partial<BlockItem>) => setBlock(bi, { items: blocks[bi].items.map((x, k) => (k === ii ? { ...x, ...it } : x)) });

  function addBlock() {
    const name = BLOCK_SUGGESTIONS.find((s) => !blocks.some((b) => b.name === s)) ?? `Block ${blocks.length + 1}`;
    onChange([...blocks, { id: newId(), name, duration_min: null, instructions: null, items: [] }]);
  }
  function addExercise(blockId: string, e: ExerciseView) {
    const item: BlockItem = { id: newId(), exercise_id: e.id, prescription: forCategory(e.category, (e.defaults ?? {}) as Prescription), notes: null };
    onChange(blocks.map((b) => (b.id === blockId ? { ...b, items: [...b.items, item] } : b)));
    setOpenItem(item.id);
  }

  return (
    <div className="space-y-4">
      {blocks.length === 0 && <p className="rounded-lg border border-dashed border-line p-4 text-sm text-muted">No blocks yet. Add a block (e.g. Warm-up), then add exercises to it.</p>}
      {blocks.map((b, bi) => {
        const minutes = b.duration_min ?? null;
        return (
          <section key={b.id} className="rounded-xl border border-line bg-white">
            <header className="flex flex-wrap items-center gap-2 border-b border-line bg-mist/60 px-3 py-2">
              <span className="rounded bg-royal px-1.5 py-0.5 text-xs font-bold text-white">BLOCK {bi + 1}</span>
              <input aria-label="Block name" className="min-w-0 flex-1 rounded-md border border-line px-2 py-1 font-semibold" maxLength={80} value={b.name} list="block-names" onChange={(e) => setBlock(bi, { name: e.target.value })} />
              <label className="flex items-center gap-1 text-xs text-muted">
                <input aria-label="Block duration in minutes" type="number" min={0} max={300} className="w-16 rounded-md border border-line px-2 py-1 text-sm text-charcoal" value={minutes ?? ''} onChange={(e) => setBlock(bi, { duration_min: e.target.value === '' ? null : Math.max(0, Math.min(300, Number(e.target.value))) })} /> min
              </label>
              <div className="flex gap-1">
                <Button size="sm" variant="ghost" aria-label="Move block up" disabled={bi === 0} onClick={() => onChange(move(blocks, bi, -1))}>↑</Button>
                <Button size="sm" variant="ghost" aria-label="Move block down" disabled={bi === blocks.length - 1} onClick={() => onChange(move(blocks, bi, 1))}>↓</Button>
                <Button size="sm" variant="ghost" onClick={() => onChange([...blocks.slice(0, bi + 1), { ...b, id: newId(), name: `${b.name} (copy)`, items: b.items.map((i) => ({ ...i, id: newId() })) }, ...blocks.slice(bi + 1)])}>Duplicate</Button>
                <Button size="sm" variant="ghost" className="text-danger" onClick={() => (b.items.length === 0 || window.confirm(`Remove block "${b.name}" and its ${b.items.length} exercise(s)?`)) && onChange(blocks.filter((_, k) => k !== bi))}>Remove</Button>
              </div>
            </header>
            <div className="space-y-2 p-3">
              <textarea aria-label="Block coaching instructions" className="w-full rounded-md border border-line px-2 py-1.5 text-sm" rows={1} maxLength={2000} placeholder="Coaching instructions for this block (optional)" value={b.instructions ?? ''} onChange={(e) => setBlock(bi, { instructions: e.target.value })} />
              {b.items.map((it, ii) => {
                const e = exercises.get(it.exercise_id);
                const open = openItem === it.id;
                return (
                  <div key={it.id} className="rounded-lg border border-line">
                    <div className="flex items-center gap-3 p-2">
                      <span className="w-5 text-center text-xs font-semibold text-muted">{ii + 1}</span>
                      {e && <div className="w-24 shrink-0"><ExerciseThumb e={e} frame="finish" /></div>}
                      <button type="button" className="min-w-0 flex-1 text-left" onClick={() => setOpenItem(open ? null : it.id)}>
                        <p className="truncate font-medium">{e?.name ?? 'Exercise no longer in the library'}</p>
                        <p className="truncate text-xs text-muted">{e ? describePrescription(e.category, it.prescription as Prescription) || 'Tap to set the prescription' : ''}</p>
                      </button>
                      <div className="flex shrink-0 gap-1">
                        <Button size="sm" variant="ghost" aria-label="Move exercise up" disabled={ii === 0} onClick={() => setBlock(bi, { items: move(b.items, ii, -1) })}>↑</Button>
                        <Button size="sm" variant="ghost" aria-label="Move exercise down" disabled={ii === b.items.length - 1} onClick={() => setBlock(bi, { items: move(b.items, ii, 1) })}>↓</Button>
                        <Button size="sm" variant="ghost" aria-label="Remove exercise" className="text-danger" onClick={() => setBlock(bi, { items: b.items.filter((_, k) => k !== ii) })}>✕</Button>
                      </div>
                    </div>
                    {open && e && (
                      <div className="space-y-2 border-t border-line p-3">
                        <PrescriptionFields category={e.category} value={it.prescription as Prescription} onChange={(prescription) => setItem(bi, ii, { prescription })} />
                        <input className="w-full rounded-md border border-line px-2 py-1.5 text-sm" maxLength={1000} placeholder="Coaching notes for this exercise (optional)" value={it.notes ?? ''} onChange={(ev) => setItem(bi, ii, { notes: ev.target.value })} />
                      </div>
                    )}
                  </div>
                );
              })}
              <Button size="sm" variant="secondary" onClick={() => setPicking(b.id)}>+ Add exercise</Button>
            </div>
          </section>
        );
      })}
      <datalist id="block-names">
        {BLOCK_SUGGESTIONS.map((s) => (
          <option key={s} value={s} />
        ))}
      </datalist>
      <Button variant="secondary" onClick={addBlock}>+ Add block</Button>
      {picking && (
        <ExercisePicker
          exercises={[...exercises.values()].filter((e) => !e.archived)}
          onClose={() => setPicking(null)}
          onPick={(e) => {
            addExercise(picking, e);
            setPicking(null);
          }}
        />
      )}
    </div>
  );
}

/** Choose an exercise from the library, with a preview before adding it. */
export function ExercisePicker({ exercises, onPick, onClose }: { exercises: ExerciseView[]; onPick: (e: ExerciseView) => void; onClose: () => void }) {
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('all');
  const [muscle, setMuscle] = useState('all');
  const [preview, setPreview] = useState<ExerciseView | null>(null);
  const muscles = useMemo(() => [...new Set(exercises.map((e) => e.primary_muscle).filter(Boolean) as string[])].sort(), [exercises]);
  const shown = exercises.filter((e) => (cat === 'all' || e.category === cat) && (muscle === 'all' || e.primary_muscle === muscle) && (!q || `${e.name} ${e.subtype ?? ''}`.toLowerCase().includes(q.toLowerCase())));
  return (
    <Drawer open onClose={onClose} title={preview ? preview.name : 'Add an exercise'} wide>
      {preview ? (
        <div className="space-y-4">
          <ExerciseDetail e={preview} />
          <div className="flex gap-2">
            <Button onClick={() => onPick(preview)}>Add to block</Button>
            <Button variant="secondary" onClick={() => setPreview(null)}>Back</Button>
          </div>
        </div>
      ) : (
        <>
          <div className="mb-3 flex flex-wrap items-end gap-2">
            <input autoFocus className="w-48 rounded-md border border-line px-3 py-1.5 text-sm" placeholder="Search" value={q} onChange={(e) => setQ(e.target.value)} />
            <Select label="Type" value={cat} onChange={setCat} options={[['all', 'All types'], ...EXERCISE_CATEGORIES.map((c) => [c, EXERCISE_CATEGORY_LABELS[c]] as [string, string])]} />
            <Select label="Muscle" value={muscle} onChange={setMuscle} options={[['all', 'All'], ...muscles.map((m) => [m, m] as [string, string])]} />
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            {shown.map((e) => (
              <div key={e.id} className="flex items-center gap-2 rounded-lg border border-line p-2">
                <button type="button" className="w-24 shrink-0" onClick={() => setPreview(e)} aria-label={`Preview ${e.name}`}>
                  <ExerciseThumb e={e} frame="finish" />
                </button>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{e.name}</p>
                  <p className="truncate text-xs text-muted">{e.primary_muscle ?? EXERCISE_CATEGORY_LABELS[e.category]}</p>
                  {e.is_custom && <Badge tone="amber">Custom</Badge>}
                </div>
                <div className="flex flex-col gap-1">
                  <Button size="sm" onClick={() => onPick(e)}>Add</Button>
                  <button type="button" className="text-xs text-royal underline" onClick={() => setPreview(e)}>Preview</button>
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </Drawer>
  );
}
