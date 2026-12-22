'use client';

import { useState } from 'react';
import { api, ApiError, fmtDate } from '../api';
import { Badge, Button, Drawer, Notice, Panel } from '../ui';

export interface TimeOffRow {
  id: string;
  practitioner_id: string | null;
  starts_at: string;
  ends_at: string;
  all_day: boolean;
  reason: string;
  reason_label: string;
  label: string;
  note: string | null;
  clashes: { id: string; starts_at: string; service_name: string; practitioner_id: string }[];
}

const REASONS: [string, string][] = [
  ['leave', 'Annual leave'],
  ['sick', 'Sick'],
  ['training', 'Training / course'],
  ['personal', 'Personal'],
  ['public_holiday', 'Public holiday / clinic closed'],
  ['other', 'Other'],
];
const todayYmd = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Australia/Melbourne' }).format(new Date());

/**
 * Time off for practitioners: block whole days, a week or more, or part of a day.
 * Online booking stops offering those times straight away. Bookings already in that
 * time are listed so they can be moved or cancelled (the client is told when you do).
 */
export function TimeOffPanel({
  rows,
  ready,
  practitioners,
  canWrite,
  reload,
  toast,
  onOpenBooking,
}: {
  rows: TimeOffRow[];
  ready: boolean;
  practitioners: { id: string; name: string; active: boolean }[];
  canWrite: boolean;
  reload: () => Promise<void>;
  toast: (t: string, tone?: 'ok' | 'err') => void;
  onOpenBooking: (id: string) => void;
}) {
  const [adding, setAdding] = useState(false);
  const name = (id: string | null) => (id === null ? 'Everyone (clinic closed)' : practitioners.find((p) => p.id === id)?.name ?? 'Removed practitioner');
  const now = new Date().toISOString();
  const current = rows.filter((r) => r.ends_at > now);
  const clashCount = current.reduce((n, r) => n + r.clashes.length, 0);

  async function remove(r: TimeOffRow) {
    if (!window.confirm(`Remove ${name(r.practitioner_id)}'s time off (${r.label})? Those times can be booked online again.`)) return;
    try {
      await api(`/api/admin/time-off/${r.id}`, { method: 'DELETE' });
      toast('Time off removed');
      await reload();
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), 'err');
    }
  }

  return (
    <Panel title="Time off – leave, sick days, closures" actions={canWrite && ready ? <Button size="sm" onClick={() => setAdding(true)}>Block out time</Button> : undefined}>
      {!ready ? (
        <Notice tone="warn">The time-off table isn&apos;t in the database yet. Run <code>supabase/migrations/20261222000024_practitioner_time_off.sql</code> in the Supabase SQL Editor, then reload.</Notice>
      ) : current.length === 0 ? (
        <p className="text-sm text-muted">No time off coming up. Block out leave, sick days or a closure and online booking stops offering those times straight away.</p>
      ) : (
        <>
          {clashCount > 0 && (
            <div className="mb-3">
              <Notice tone="warn">
                {clashCount} booking{clashCount === 1 ? ' falls' : 's fall'} in time off. Click {clashCount === 1 ? 'it' : 'each one'} to move or cancel it – the client is emailed when you do.
              </Notice>
            </div>
          )}
          <ul className="divide-y divide-line text-sm">
            {current.map((r) => (
              <li key={r.id} className="flex flex-wrap items-start justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="font-medium">
                    {name(r.practitioner_id)} <Badge tone={r.reason === 'sick' ? 'amber' : r.reason === 'public_holiday' ? 'blue' : 'neutral'}>{r.reason_label}</Badge>
                  </p>
                  <p className="mt-0.5 text-muted">{r.label}{r.note ? ` · ${r.note}` : ''}</p>
                  {r.clashes.length > 0 && (
                    <ul className="mt-1.5 space-y-1">
                      {r.clashes.map((c) => (
                        <li key={c.id}>
                          <button type="button" className="text-left text-xs font-medium text-warn underline-offset-2 hover:underline" onClick={() => onOpenBooking(c.id)}>
                            ⚠ Booked: {c.service_name} · {fmtDate(c.starts_at)}{r.practitioner_id === null ? ` · ${name(c.practitioner_id)}` : ''} – move or cancel
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
                {canWrite && <Button size="sm" variant="ghost" onClick={() => remove(r)}>Remove</Button>}
              </li>
            ))}
          </ul>
        </>
      )}
      {adding && <TimeOffDrawer practitioners={practitioners.filter((p) => p.active)} onClose={() => setAdding(false)} reload={reload} toast={toast} />}
    </Panel>
  );
}

function TimeOffDrawer({ practitioners, onClose, reload, toast }: { practitioners: { id: string; name: string }[]; onClose: () => void; reload: () => Promise<void>; toast: (t: string, tone?: 'ok' | 'err') => void }) {
  const today = todayYmd();
  const [v, setV] = useState({ practitioner_id: practitioners[0]?.id ?? 'all', kind: 'days' as 'days' | 'hours', start_date: today, end_date: today, start_time: '09:00', end_time: '13:00', reason: 'leave', note: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setV({ ...v, [k]: e.target.value });

  async function save() {
    setBusy(true);
    setErrors({});
    try {
      const body = v.kind === 'days'
        ? { practitioner_id: v.practitioner_id, kind: 'days', start_date: v.start_date, end_date: v.end_date < v.start_date ? v.start_date : v.end_date, reason: v.reason, note: v.note || null }
        : { practitioner_id: v.practitioner_id, kind: 'hours', start_date: v.start_date, start_time: v.start_time, end_time: v.end_time, reason: v.reason, note: v.note || null };
      const r = await api<{ clashes: unknown[] }>('/api/admin/time-off', { body });
      toast(r.clashes.length ? `Time off saved. ${r.clashes.length} booking${r.clashes.length === 1 ? '' : 's'} in that time need moving or cancelling.` : 'Time off saved – online booking won’t offer those times.', r.clashes.length ? 'err' : 'ok');
      await reload();
      onClose();
    } catch (e) {
      if (e instanceof ApiError && e.fields) setErrors(e.fields);
      toast(e instanceof Error ? e.message : String(e), 'err');
    } finally {
      setBusy(false);
    }
  }

  const field = 'mt-1 block w-full rounded-md border border-line bg-white px-3 py-2';
  return (
    <Drawer open onClose={onClose} title="Block out time">
      <div className="space-y-4 rounded-xl border border-line bg-white p-5 text-sm">
        <label className="block">
          <span className="font-medium">Who</span>
          <select className={field} value={v.practitioner_id} onChange={set('practitioner_id')}>
            {practitioners.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            <option value="all">Everyone – clinic closed</option>
          </select>
        </label>
        <fieldset>
          <legend className="font-medium">How long</legend>
          <div className="mt-1 flex gap-2">
            {([['days', 'Whole day(s) / week(s)'], ['hours', 'Part of a day']] as const).map(([k, l]) => (
              <button key={k} type="button" aria-pressed={v.kind === k} onClick={() => setV({ ...v, kind: k })} className={`rounded-md border px-3 py-2 ${v.kind === k ? 'border-royal bg-royal text-white' : 'border-line bg-white hover:border-royal'}`}>
                {l}
              </button>
            ))}
          </div>
        </fieldset>
        {v.kind === 'days' ? (
          <div className="grid grid-cols-2 gap-3">
            <label className="block"><span className="font-medium">First day off</span><input type="date" className={field} value={v.start_date} onChange={(e) => setV({ ...v, start_date: e.target.value, end_date: v.end_date < e.target.value ? e.target.value : v.end_date })} /></label>
            <label className="block"><span className="font-medium">Last day off</span><input type="date" className={field} min={v.start_date} value={v.end_date} onChange={set('end_date')} />{errors.end_date && <span className="mt-1 block text-xs text-danger">{errors.end_date}</span>}</label>
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-3">
            <label className="block"><span className="font-medium">Day</span><input type="date" className={field} value={v.start_date} onChange={set('start_date')} /></label>
            <label className="block"><span className="font-medium">From</span><input type="time" step={900} className={field} value={v.start_time} onChange={set('start_time')} /></label>
            <label className="block"><span className="font-medium">Until</span><input type="time" step={900} className={field} value={v.end_time} onChange={set('end_time')} />{errors.end_time && <span className="mt-1 block text-xs text-danger">{errors.end_time}</span>}</label>
          </div>
        )}
        <label className="block">
          <span className="font-medium">Reason</span>
          <select className={field} value={v.reason} onChange={set('reason')}>
            {REASONS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </label>
        <label className="block">
          <span className="font-medium">Note (optional, staff only)</span>
          <input className={field} maxLength={300} value={v.note} onChange={set('note')} placeholder="e.g. Back Monday" />
        </label>
        <p className="text-xs text-muted">Online booking stops offering these times straight away. Existing bookings aren’t cancelled automatically – you’ll see any that clash so you can move or cancel them.</p>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button disabled={busy} onClick={save}>{busy ? 'Saving…' : 'Save time off'}</Button>
        </div>
      </div>
    </Drawer>
  );
}
