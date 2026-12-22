'use client';

import { useState } from 'react';
import { ApiError, api, fmtMoney, useApi } from '../api';
import { BarList, ColumnChart } from '../charts';
import { Badge, Button, DataTable, Drawer, ErrorNote, Loading, Panel, Select, StatCard, useToast } from '../ui';

type Method = 'cash' | 'card' | 'online' | 'bank_transfer';
type Area = 'clinic' | 'academy' | 'clubs' | 'other';
interface Bucket {
  key: string;
  label: string;
  total: number;
  count: number;
  by_method: Record<Method, number>;
  by_area: Record<Area, number>;
}
interface Line {
  date: string;
  area: Area;
  method: Method;
  amount_cents: number;
  description: string;
  source: 'booking' | 'online' | 'invoice' | 'income';
  ref: string;
}
interface Report {
  period: string;
  from: string;
  to: string;
  totals: Omit<Bucket, 'key' | 'label'>;
  buckets: Bucket[];
  lines: Line[];
  lines_total: number;
  clubs_included: boolean;
  labels: { methods: Record<Method, string>; areas: Record<Area, string> };
}

const PERIODS: [string, string][] = [
  ['day', 'Daily'],
  ['week', 'Weekly'],
  ['month', 'Monthly'],
  ['year', 'Annual'],
  ['fy', 'Financial year'],
];
const METHODS: Method[] = ['cash', 'card', 'online', 'bank_transfer'];
const AREAS: Area[] = ['clinic', 'academy', 'clubs', 'other'];
const METHOD_LABEL: Record<Method, string> = { cash: 'Cash', card: 'Card', online: 'Online', bank_transfer: 'Bank transfer' };
const AREA_LABEL: Record<Area, string> = { clinic: 'Clinic bookings', academy: 'Academy', clubs: 'Clubs', other: 'Other work' };
const SOURCE_LABEL: Record<Line['source'], string> = { booking: 'Booking', online: 'Online payment', invoice: 'Club invoice', income: 'Entered by hand' };
const dollars = (v: number) => `$${Math.round(v).toLocaleString('en-AU')}`;
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Australia/Melbourne' }).format(new Date());

/**
 * Revenue reports: daily, weekly, monthly, annual or by financial year, filtered by area
 * (clinic bookings, Academy, clubs, other work) and how it was paid (cash, card, online,
 * bank transfer). Only real records count – bookings marked paid, online payments, club
 * invoices and income entered by hand.
 */
export function RevenueReportsPanel({ canSeeClubs }: { canSeeClubs: boolean }) {
  const [period, setPeriod] = useState('month');
  const [area, setArea] = useState('all');
  const [method, setMethod] = useState('all');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [adding, setAdding] = useState(false);
  const { toast, toastNode } = useToast();
  const qs = new URLSearchParams({ period, area, method, ...(from ? { from } : {}), ...(to ? { to } : {}) }).toString();
  const { data, error, loading, reload } = useApi<Report>(`/api/admin/revenue/report?${qs}`);

  async function removeIncome(l: Line) {
    if (!window.confirm(`Delete "${l.description}" (${fmtMoney(l.amount_cents)} on ${l.date})?`)) return;
    try {
      await api(`/api/admin/revenue/income/${l.ref}`, { method: 'DELETE' });
      toast('Deleted');
      await reload();
    } catch (e) {
      toast(e instanceof ApiError ? e.message : 'Could not delete', 'err');
    }
  }

  const areaOptions: [string, string][] = [['all', 'All areas'], ...AREAS.filter((a) => a !== 'clubs' || canSeeClubs).map((a) => [a, AREA_LABEL[a]] as [string, string])];
  const t = data?.totals;

  return (
    <Panel
      title="Revenue reports"
      actions={
        <div className="flex gap-2">
          <Button size="sm" variant="secondary" onClick={() => setAdding(true)}>Add other income</Button>
          <a href={`/api/admin/revenue/report?${qs}&format=csv`} className="inline-flex items-center rounded-md border border-line bg-white px-2.5 py-1.5 text-xs font-medium text-charcoal hover:border-royal hover:text-royal">Download CSV</a>
        </div>
      }
    >
      {toastNode}
      <div className="mb-4 flex flex-wrap gap-1.5" role="tablist" aria-label="Report period">
        {PERIODS.map(([k, l]) => (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={period === k}
            onClick={() => {
              setPeriod(k);
              setFrom('');
              setTo('');
            }}
            className={`rounded-full px-3 py-1.5 text-sm font-medium ${period === k ? 'bg-royal text-white' : 'border border-line bg-white text-charcoal hover:border-royal'}`}
          >
            {l}
          </button>
        ))}
      </div>
      <div className="mb-5 flex flex-wrap items-end gap-3">
        <Select label="Area" value={area} onChange={setArea} options={areaOptions} />
        <Select label="Paid by" value={method} onChange={setMethod} options={[['all', 'All methods'], ...METHODS.map((m) => [m, METHOD_LABEL[m]] as [string, string])]} />
        <label className="text-sm">
          <span className="block text-xs text-muted">From</span>
          <input type="date" className="mt-1 rounded-md border border-line px-2 py-1.5" value={from || data?.from || ''} max={to || today()} onChange={(e) => setFrom(e.target.value)} />
        </label>
        <label className="text-sm">
          <span className="block text-xs text-muted">To</span>
          <input type="date" className="mt-1 rounded-md border border-line px-2 py-1.5" value={to || data?.to || ''} max={today()} onChange={(e) => setTo(e.target.value)} />
        </label>
        {(from || to) && (
          <Button size="sm" variant="ghost" onClick={() => { setFrom(''); setTo(''); }}>Reset dates</Button>
        )}
      </div>

      {error && <ErrorNote message={error} />}
      {loading && !data && <Loading />}
      {data && t && (
        <div className="space-y-6">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <StatCard label="Total" value={fmtMoney(t.total)} hint={`${t.count} payment${t.count === 1 ? '' : 's'}`} />
            {METHODS.map((m) => (
              <StatCard key={m} label={METHOD_LABEL[m]} value={fmtMoney(t.by_method[m])} hint={t.total ? `${Math.round((t.by_method[m] / t.total) * 100)}%` : undefined} />
            ))}
          </div>

          <div>
            <h3 className="mb-3 text-sm font-semibold">{PERIODS.find(([k]) => k === period)?.[1]} revenue</h3>
            <div className="pl-12">
              <ColumnChart data={data.buckets.map((b) => ({ label: shortLabel(period, b), value: b.total / 100, sub: b.label }))} valueLabel="" format={dollars} />
            </div>
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <div>
              <h3 className="mb-3 text-sm font-semibold">By area</h3>
              <BarList data={AREAS.filter((a) => a !== 'clubs' || data.clubs_included).map((a) => ({ label: AREA_LABEL[a], value: t.by_area[a] / 100 }))} valueLabel="" format={dollars} />
            </div>
            <div>
              <h3 className="mb-3 text-sm font-semibold">By payment method</h3>
              <BarList data={METHODS.map((m) => ({ label: METHOD_LABEL[m], value: t.by_method[m] / 100 }))} valueLabel="" format={dollars} />
            </div>
          </div>

          <div>
            <h3 className="mb-2 text-sm font-semibold">Breakdown</h3>
            <div className="overflow-x-auto rounded-xl border border-line">
              <table className="w-full min-w-[640px] text-sm">
                <thead className="bg-mist text-left text-xs text-muted">
                  <tr>
                    <th className="px-3 py-2 font-medium">Period</th>
                    {METHODS.map((m) => <th key={m} className="px-3 py-2 text-right font-medium">{METHOD_LABEL[m]}</th>)}
                    <th className="px-3 py-2 text-right font-medium">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {[...data.buckets].reverse().map((b) => (
                    <tr key={b.key} className={b.total ? '' : 'text-muted'}>
                      <td className="px-3 py-2">{b.label}</td>
                      {METHODS.map((m) => <td key={m} className="px-3 py-2 text-right tabular-nums">{b.by_method[m] ? fmtMoney(b.by_method[m]) : '–'}</td>)}
                      <td className="px-3 py-2 text-right font-semibold tabular-nums">{fmtMoney(b.total)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="border-t-2 border-line font-semibold">
                  <tr>
                    <td className="px-3 py-2">Total</td>
                    {METHODS.map((m) => <td key={m} className="px-3 py-2 text-right tabular-nums">{fmtMoney(t.by_method[m])}</td>)}
                    <td className="px-3 py-2 text-right tabular-nums">{fmtMoney(t.total)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>

          <div>
            <h3 className="mb-2 text-sm font-semibold">
              Payments{data.lines_total > data.lines.length && <span className="font-normal text-muted"> · showing the latest {data.lines.length} of {data.lines_total} (the CSV has them all)</span>}
            </h3>
            <DataTable
              rows={data.lines.map((l) => ({ ...l, id: `${l.source}:${l.ref}` }))}
              search={(l) => `${l.description} ${AREA_LABEL[l.area]} ${METHOD_LABEL[l.method]}`}
              empty="Nothing recorded for these dates and filters."
              columns={[
                { key: 'date', header: 'Date', sortValue: (l) => l.date, render: (l) => l.date.split('-').reverse().join('/') },
                { key: 'desc', header: 'For', render: (l) => l.description },
                { key: 'area', header: 'Area', render: (l) => AREA_LABEL[l.area] },
                { key: 'method', header: 'Paid by', render: (l) => <Badge tone={l.method === 'cash' ? 'amber' : l.method === 'card' ? 'blue' : l.method === 'online' ? 'sky' : 'green'}>{METHOD_LABEL[l.method]}</Badge> },
                { key: 'amt', header: 'Amount', sortValue: (l) => l.amount_cents, render: (l) => <span className="tabular-nums">{fmtMoney(l.amount_cents)}</span> },
                { key: 'src', header: 'From', render: (l) => (l.source === 'income' ? <span className="whitespace-nowrap">{SOURCE_LABEL[l.source]} <button type="button" className="ml-1 text-xs text-danger underline" onClick={() => removeIncome(l)}>Delete</button></span> : SOURCE_LABEL[l.source]) },
              ]}
            />
          </div>
          <p className="text-xs text-muted">
            Counts bookings marked paid (cash, card or bank transfer), online card payments, bank transfers you&apos;ve ticked off{data.clubs_included ? ', club invoice payments' : ''} and income added by hand. A booking marked &ldquo;paid online&rdquo; is counted once, from the online payment. Discounted bookings count what the client actually paid.
            {!data.clubs_included && ' Club invoices are visible to the owner only.'}
          </p>
        </div>
      )}
      <IncomeDrawer open={adding} canSeeClubs={canSeeClubs} onClose={() => setAdding(false)} onSaved={async () => { setAdding(false); toast('Income added'); await reload(); }} />
    </Panel>
  );
}

function shortLabel(period: string, b: Bucket): string {
  if (period === 'day') return `${Number(b.key.slice(8, 10))}/${Number(b.key.slice(5, 7))}`;
  if (period === 'week') return `${Number(b.key.slice(8, 10))}/${Number(b.key.slice(5, 7))}`;
  if (period === 'month') return b.label.slice(0, 3);
  return b.label.replace('FY ', '');
}

function IncomeDrawer({ open, canSeeClubs, onClose, onSaved }: { open: boolean; canSeeClubs: boolean; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState({ received_on: today(), area: 'other', method: 'bank_transfer', amount: '', description: '' });
  const [err, setErr] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  async function save() {
    setSaving(true);
    setErr(null);
    try {
      await api('/api/admin/revenue/income', { body: { received_on: f.received_on, area: f.area, method: f.method, amount_cents: Math.round(Number(f.amount) * 100), description: f.description } });
      setF({ received_on: today(), area: 'other', method: 'bank_transfer', amount: '', description: '' });
      onSaved();
    } catch (e) {
      const fields = e instanceof ApiError ? e.fields : undefined;
      setErr(fields && Object.keys(fields).length ? Object.values(fields).join(' ') : e instanceof ApiError ? e.message : 'Could not save');
    } finally {
      setSaving(false);
    }
  }
  const input = 'mt-1 w-full rounded-md border border-line px-3 py-2 text-sm';
  return (
    <Drawer open={open} onClose={onClose} title="Add other income">
      <div className="space-y-4 text-sm">
        <p className="text-muted">For money that came in without a booking, online payment or club invoice – e.g. corporate work, a talk, or cash for an Academy casual. Don&apos;t add bookings here: mark those paid on the booking instead.</p>
        <label className="block font-medium">
          What was it for?
          <input className={input} maxLength={300} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} placeholder="e.g. Body Tune Workforce – Acme screening day" />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="block font-medium">
            Amount ($)
            <input className={input} type="number" min={0} step="0.01" inputMode="decimal" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} />
          </label>
          <label className="block font-medium">
            Date received
            <input className={input} type="date" max={today()} value={f.received_on} onChange={(e) => setF({ ...f, received_on: e.target.value })} />
          </label>
          <label className="block font-medium">
            Area
            <select className={input} value={f.area} onChange={(e) => setF({ ...f, area: e.target.value })}>
              {AREAS.filter((a) => a !== 'clubs' || canSeeClubs).map((a) => <option key={a} value={a}>{AREA_LABEL[a]}</option>)}
            </select>
          </label>
          <label className="block font-medium">
            Paid by
            <select className={input} value={f.method} onChange={(e) => setF({ ...f, method: e.target.value })}>
              {METHODS.map((m) => <option key={m} value={m}>{METHOD_LABEL[m]}</option>)}
            </select>
          </label>
        </div>
        {err && <ErrorNote message={err} />}
        <div className="flex gap-2">
          <Button onClick={save} disabled={saving || !f.amount || Number(f.amount) <= 0 || f.description.trim().length < 2}>{saving ? 'Saving…' : 'Add income'}</Button>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
        </div>
      </div>
    </Drawer>
  );
}
