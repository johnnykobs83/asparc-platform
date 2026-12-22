'use client';

import { useEffect, useMemo, useState } from 'react';
import { api, fmtDate, label, useApi } from '../api';
import { Badge, Button, DataTable, Drawer, ErrorNote, KV, Loading, Notice, Panel, useToast } from '../ui';
import { clockLabel, melbourneLocal, money, PRACTITIONER_COLOURS, practitionerColours, WeekCalendar } from './WeekCalendar';
import { TimeOffPanel, type TimeOffRow } from './TimeOff';

type Can = (p: string) => boolean;
type Hours = Record<string, { start: number; end: number }[]>;

interface PractitionerRow {
  id: string;
  name: string;
  title: string | null;
  service_ids: string[];
  weekly_hours: Hours;
  buffer_minutes: number;
  active: boolean;
  /** The same person in the staff planner (lets them see their own clients' health forms). */
  staff_member_id?: string | null;
  /** Calendar colour; null = picked automatically. */
  colour?: string | null;
}
interface ServiceRow {
  id: string;
  slug?: string;
  name: string;
  category: string;
  duration_minutes: number | null;
  availability: string;
  is_public: boolean;
}
interface AppointmentRow {
  id: string;
  service_name: string;
  practitioner_id: string;
  practitioner_name: string;
  starts_at: string;
  ends_at: string;
  status: string;
  notes: string | null;
  list_price_cents: number | null;
  final_price_cents: number | null;
  charge_cents: number | null;
  price_note: string | null;
  /** How the client paid, once staff mark it (cash, card, online, bank transfer). */
  paid_cents?: number | null;
  paid_method?: 'cash' | 'card' | 'online' | 'bank_transfer' | null;
  paid_at?: string | null;
  paid_by?: string | null;
  customer_id: string;
  /** Set when the booking is one of a repeating booking. */
  series_id?: string | null;
  customer: { full_name: string; email: string | null; phone: string | null } | null;
}
interface ClientHit { id: string; full_name: string; email: string | null; phone: string | null; visits: number; last_visit: string | null; form: string }

/** A reason the % buttons filled in (staff can overwrite it). */
const AUTO_NOTE = /^\d+% discount$/;
const PAY_LABEL = { cash: 'Cash', card: 'Card', online: 'Online', bank_transfer: 'Bank transfer' } as const;
const PAY_METHODS = ['cash', 'card', 'online', 'bank_transfer'] as const;
/** "$15 off (20%)" – how far a price is below the list price. */
function discountText(listCents: number | null, finalCents: number | null): string | null {
  if (listCents == null || finalCents == null || finalCents === listCents) return null;
  const diff = listCents - finalCents;
  const pct = listCents ? Math.round((Math.abs(diff) / listCents) * 1000) / 10 : 0;
  const amt = `$${(Math.abs(diff) / 100).toFixed(Math.abs(diff) % 100 ? 2 : 0)}`;
  return diff > 0 ? `${amt} off (${pct}%)` : `${amt} above the list price`;
}

const ymdPlus = (ymd: string, days: number) => new Date(Date.parse(`${ymd}T00:00:00Z`) + days * 86400000).toISOString().slice(0, 10);
const shortDay = (ymd: string) => new Intl.DateTimeFormat('en-AU', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${ymd}T00:00:00Z`));
const MAX_REPEATS = 52;
/** The dates a repeating booking would land on (the server works this out the same way). */
function repeatDates(first: string, everyWeeks: number, mode: 'count' | 'until', count: number, until: string): string[] {
  const out: string[] = [];
  for (let i = 0; out.length <= MAX_REPEATS; i++) {
    const d = ymdPlus(first, i * everyWeeks * 7);
    if (mode === 'count' ? out.length >= count : !until || d > until) break;
    out.push(d);
  }
  return out;
}

// Monday first, as people read a working week. Keys match JavaScript's getDay().
const DAYS: [key: string, name: string][] = [['1', 'Monday'], ['2', 'Tuesday'], ['3', 'Wednesday'], ['4', 'Thursday'], ['5', 'Friday'], ['6', 'Saturday'], ['0', 'Sunday']];
const toTime = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const toMinutes = (t: string) => {
  const [h, m] = t.split(':').map(Number);
  return h * 60 + (m || 0);
};
const hoursSummary = (h: Hours) =>
  DAYS.filter(([k]) => h[k]?.length)
    .map(([k, n]) => `${n.slice(0, 3)} ${h[k].map((w) => `${toTime(w.start)}–${toTime(w.end)}`).join(', ')}`)
    .join(' · ') || 'No hours set';

const blank: Omit<PractitionerRow, 'id'> = { name: '', title: '', service_ids: [], weekly_hours: {}, buffer_minutes: 0, active: true, staff_member_id: null, colour: null };
const STATUS_TONE: Record<string, 'green' | 'neutral' | 'red' | 'amber'> = { confirmed: 'green', completed: 'neutral', cancelled: 'red', no_show: 'amber' };

/** Online self-service bookings: who can be booked and when, plus the appointments customers have made. */
export function OnlineBookingPanel({ can }: { can: Can }) {
  const practitioners = useApi<{ ready: boolean; practitioners: PractitionerRow[] }>('/api/admin/practitioners');
  const appointments = useApi<{ ready: boolean; email_ready?: boolean; appointments: AppointmentRow[] }>('/api/admin/appointments');
  const services = useApi<{ services: ServiceRow[] }>('/api/admin/services');
  const timeOff = useApi<{ ready: boolean; time_off: TimeOffRow[] }>('/api/admin/time-off');
  // Moving or cancelling a booking can clear a time-off clash: refresh the list with the bookings.
  const reloadTimeOff = timeOff.reload;
  useEffect(() => {
    if (appointments.data) void reloadTimeOff();
  }, [appointments.data, reloadTimeOff]);
  const staffList = useApi<{ staff: { id: string; full_name: string; active: boolean }[] }>(can('services:write') ? '/api/admin/planner/staff' : null);
  const [editing, setEditing] = useState<{ id: string | null; draft: Omit<PractitionerRow, 'id'> } | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [show, setShow] = useState('upcoming');
  const [view, setView] = useState<'week' | 'list'>('week');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const { toast, toastNode } = useToast();

  const bookable = useMemo(() => (services.data?.services ?? []).filter((s) => s.duration_minutes && s.category !== 'academy'), [services.data]);
  const serviceName = useMemo(() => new Map((services.data?.services ?? []).map((s) => [s.id, s.name])), [services.data]);
  const rows = useMemo(() => {
    const all = appointments.data?.appointments ?? [];
    const now = new Date().toISOString();
    if (show === 'upcoming') return all.filter((a) => a.status === 'confirmed' && a.ends_at >= now);
    if (show === 'past') return all.filter((a) => a.ends_at < now || a.status !== 'confirmed');
    return all;
  }, [appointments.data, show]);

  type EmailStatus = 'sent' | 'not_configured' | 'no_email' | 'failed' | null | undefined;
  /** Tells staff what happened with the customer's email after a change. */
  const emailNote = (st: EmailStatus) =>
    st === 'sent' ? ' The customer has been emailed.' : st === 'no_email' ? ' No email on file – please let the customer know.' : st === 'not_configured' ? ' Email is not set up yet – please let the customer know.' : st === 'failed' ? ' The email could not be sent – please let the customer know.' : '';
  const emailReady = Boolean(appointments.data?.email_ready);
  /** What the confirmation prompt says about telling the customer. */
  const willTell = (a: { customer: AppointmentRow['customer'] }) => (emailReady && a.customer?.email ? 'The customer will be emailed.' : 'The customer will not be emailed – please let them know.');

  /** Cancels this booking and every later one in the same repeating booking. */
  async function cancelFollowing(a: AppointmentRow) {
    const n = (appointments.data?.appointments ?? []).filter((x) => x.series_id === a.series_id && x.starts_at >= a.starts_at && x.status === 'confirmed').length;
    if (!window.confirm(`Cancel ${n} bookings for ${a.customer?.full_name ?? 'this customer'}, from ${fmtDate(a.starts_at)} onwards? Those times become available to other customers.\n\n${emailReady && a.customer?.email ? 'The customer will get one email listing them.' : 'The customer will not be emailed – please let them know.'}`)) return;
    try {
      const r = await api<{ cancelled: number; customer_email?: EmailStatus }>(`/api/admin/appointments/${a.id}`, { method: 'PATCH', body: { status: 'cancelled', scope: 'following' } });
      toast(`${r.cancelled} booking${r.cancelled === 1 ? '' : 's'} cancelled.${emailNote(r.customer_email)}`, r.customer_email === 'failed' ? 'err' : 'ok');
      await appointments.reload();
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), 'err');
    }
  }

  async function setStatus(a: AppointmentRow, status: string) {
    if (status === 'cancelled' && !window.confirm(`Cancel ${a.customer?.full_name ?? 'this'} booking for ${fmtDate(a.starts_at)}? The time becomes available to other customers.\n\n${willTell(a)}`)) return;
    try {
      const r = await api<{ customer_email?: EmailStatus }>(`/api/admin/appointments/${a.id}`, { method: 'PATCH', body: { status } });
      toast(`Booking marked ${label(status).toLowerCase()}.${emailNote(r.customer_email)}`, r.customer_email === 'failed' ? 'err' : 'ok');
      await appointments.reload();
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), 'err');
    }
  }

  const dayName = (ymd: string) => new Intl.DateTimeFormat('en-AU', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(`${ymd}T00:00:00Z`));

  async function move(a: { id: string; customer: AppointmentRow['customer'] }, date: string, minutes: number) {
    if (!window.confirm(`Move ${a.customer?.full_name ?? 'this booking'} to ${dayName(date)} at ${clockLabel(minutes)}?\n\n${willTell(a)}`)) return;
    try {
      const r = await api<{ customer_email?: EmailStatus }>(`/api/admin/appointments/${a.id}`, { method: 'PATCH', body: { move: { date, minutes } } });
      toast(`Moved to ${dayName(date)}, ${clockLabel(minutes)}.${emailNote(r.customer_email)}`, r.customer_email === 'failed' ? 'err' : 'ok');
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), 'err');
    }
    await appointments.reload();
  }

  // Editable copies of the selected booking's day/time and price.
  const [moveDate, setMoveDate] = useState('');
  const [moveTime, setMoveTime] = useState('');
  const [priceInput, setPriceInput] = useState('');
  const [priceNote, setPriceNote] = useState('');
  const [payAmount, setPayAmount] = useState('');
  const selectedRow = (appointments.data?.appointments ?? []).find((a) => a.id === selectedId) ?? null;
  const selectedKey = selectedRow ? `${selectedRow.id}|${selectedRow.starts_at}|${selectedRow.final_price_cents}|${selectedRow.price_note}|${selectedRow.paid_at ?? ''}` : '';
  useEffect(() => {
    if (!selectedRow) return;
    const at = melbourneLocal(selectedRow.starts_at);
    setMoveDate(at.ymd);
    setMoveTime(`${String(Math.floor(at.minutes / 60)).padStart(2, '0')}:${String(at.minutes % 60).padStart(2, '0')}`);
    setPriceInput(selectedRow.charge_cents != null ? (selectedRow.charge_cents / 100).toFixed(2) : '');
    setPriceNote(selectedRow.price_note ?? '');
    setPayAmount(selectedRow.paid_cents != null ? (selectedRow.paid_cents / 100).toFixed(2) : selectedRow.charge_cents != null ? (selectedRow.charge_cents / 100).toFixed(2) : '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedKey]);

  async function savePrice(a: AppointmentRow, finalCents: number | null) {
    try {
      const r = await api<{ customer_email?: EmailStatus }>(`/api/admin/appointments/${a.id}`, { method: 'PATCH', body: { price: { final_price_cents: finalCents, note: priceNote.trim() || null } } });
      toast(`${finalCents === null ? 'Price reset to the list price' : `Price set to ${money(finalCents)}`}.${emailNote(r.customer_email)}`, r.customer_email === 'failed' ? 'err' : 'ok');
      await appointments.reload();
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), 'err');
    }
  }
  const applyPercent = (a: AppointmentRow, pct: number) => {
    if (a.list_price_cents == null) return;
    setPriceInput(((a.list_price_cents * (100 - pct)) / 10000).toFixed(2));
    // Keep a reason staff typed; replace one the % buttons filled in.
    if (!priceNote.trim() || AUTO_NOTE.test(priceNote.trim())) setPriceNote(`${pct}% discount`);
  };

  async function savePayment(a: AppointmentRow, method: NonNullable<AppointmentRow['paid_method']> | null) {
    const cents = Math.round(Number(payAmount) * 100);
    if (method && (payAmount === '' || Number.isNaN(cents) || cents < 0)) {
      toast('Enter the amount paid.', 'err');
      return;
    }
    if (!method && !window.confirm('Mark this booking as not paid?')) return;
    try {
      await api(`/api/admin/appointments/${a.id}`, { method: 'PATCH', body: { payment: method ? { method, amount_cents: cents } : null } });
      toast(method ? `Marked paid: ${money(cents)} – ${PAY_LABEL[method]}.` : 'Marked as not paid.');
      await appointments.reload();
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), 'err');
    }
  }

  interface NewBooking { practitioner_id: string; service_id: string; service_name: string; date: string; time: string; duration: string; full_name: string; email: string; phone: string; notes: string; price: string; list_price: string; price_note: string; customer_id: string; repeat_every: string; repeat_mode: 'count' | 'until'; repeat_count: string; repeat_until: string }
  const [adding, setAdding] = useState<NewBooking | null>(null);
  const [addError, setAddError] = useState<{ message: string; fields: Record<string, string> } | null>(null);
  const [addSaving, setAddSaving] = useState(false);
  const activePractitioners = (practitioners.data?.practitioners ?? []).filter((x) => x.active);
  const allServices = services.data?.services ?? [];

  function startAdd(date: string, minutes: number, practitionerId?: string) {
    const first = activePractitioners.find((x) => x.id === practitionerId) ?? activePractitioners[0];
    if (!first) {
      toast('Add a practitioner first.', 'err');
      return;
    }
    setAddError(null);
    setAdding({ practitioner_id: first.id, service_id: '', service_name: '', date, time: `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`, duration: '', full_name: '', email: '', phone: '', notes: '', price: '', list_price: '', price_note: '', customer_id: '', repeat_every: '', repeat_mode: 'count', repeat_count: '6', repeat_until: '' });
    setClientQuery('');
    setClientHits([]);
  }
  const patchAdd = (v: Partial<NewBooking>) => setAdding((a) => (a ? { ...a, ...v } : a));
  /** The new booking's price differs from the service's list price – a reason is then required. */
  const addDiscounted = !!adding && adding.list_price !== '' && adding.price !== '' && Math.round(Number(adding.price) * 100) !== Math.round(Number(adding.list_price) * 100);
  const addPercent = (pct: number) => {
    if (!adding || adding.list_price === '') return;
    const note = adding.price_note.trim();
    patchAdd({ price: ((Number(adding.list_price) * (100 - pct)) / 100).toFixed(2), price_note: !note || AUTO_NOTE.test(note) ? `${pct}% discount` : adding.price_note });
  };

  /** Client picker: search the client database so returning clients keep one record and their history. */
  const [clientQuery, setClientQuery] = useState('');
  const [clientHits, setClientHits] = useState<ClientHit[]>([]);
  useEffect(() => {
    const q = clientQuery.trim();
    if (q.length < 2) {
      setClientHits([]);
      return;
    }
    const t = setTimeout(() => {
      api<{ clients: ClientHit[] }>(`/api/admin/clients?q=${encodeURIComponent(q)}&limit=8`)
        .then((r) => setClientHits(r.clients))
        .catch(() => setClientHits([]));
    }, 250);
    return () => clearTimeout(t);
  }, [clientQuery]);
  function pickClient(c: ClientHit) {
    patchAdd({ customer_id: c.id, full_name: c.full_name, email: c.email ?? '', phone: c.phone ?? '' });
    setClientQuery('');
    setClientHits([]);
  }
  /** Choosing a service fills in its usual length and price; staff can change both. */
  function chooseService(id: string) {
    const svc = allServices.find((x) => x.id === id) as (ServiceRow & { price_cents?: number | null; price_status?: string }) | undefined;
    const list = svc && svc.price_status !== 'on_enquiry' && svc.price_cents != null ? (svc.price_cents / 100).toFixed(2) : '';
    patchAdd({ service_id: id, duration: svc?.duration_minutes ? String(svc.duration_minutes) : '', price: list, list_price: list, price_note: '' });
  }

  async function submitAdd() {
    if (!adding || addSaving) return;
    setAddSaving(true);
    setAddError(null);
    try {
      const r = await api<{ customer_email?: EmailStatus; pre_visit_form?: string; booked?: number; skipped?: { date: string; reason: string }[] }>('/api/admin/appointments', {
        body: {
          practitioner_id: adding.practitioner_id,
          service_id: adding.service_id || null,
          service_name: adding.service_id ? undefined : adding.service_name.trim() || undefined,
          date: adding.date,
          minutes: Number(adding.time.slice(0, 2)) * 60 + Number(adding.time.slice(3, 5)),
          duration_minutes: adding.duration ? Number(adding.duration) : undefined,
          full_name: adding.full_name,
          email: adding.email.trim() || undefined,
          phone: adding.phone.trim() || undefined,
          notes: adding.notes.trim() || undefined,
          price_cents: adding.price === '' ? undefined : Math.round(Number(adding.price) * 100),
          price_note: addDiscounted ? adding.price_note.trim() || undefined : undefined,
          customer_id: adding.customer_id || undefined,
          repeat: adding.repeat_every
            ? { every_weeks: Number(adding.repeat_every), ...(adding.repeat_mode === 'count' ? { count: Number(adding.repeat_count) || 0 } : { until: adding.repeat_until || undefined }) }
            : undefined,
        },
      });
      setAdding(null);
      const form = r.pre_visit_form === 'sent' ? ' The pre-visit health form was emailed too.' : '';
      const many = (r.booked ?? 1) > 1 ? `${r.booked} bookings added.` : 'Booking added.';
      const missed = r.skipped?.length ? ` Not booked (time already taken): ${r.skipped.map((x) => shortDay(x.date)).join(', ')}.` : '';
      toast(`${many}${missed}${emailNote(r.customer_email)}${form}`, r.customer_email === 'failed' || r.skipped?.length ? 'err' : 'ok');
      await appointments.reload();
    } catch (e) {
      const fields = (e as { fields?: Record<string, string> }).fields ?? {};
      setAddError({ message: e instanceof Error ? e.message : String(e), fields });
    } finally {
      setAddSaving(false);
    }
  }

  async function save() {
    if (!editing) return;
    setSaving(true);
    setFormError(null);
    try {
      const body = { ...editing.draft, title: editing.draft.title || null };
      if (editing.id) await api(`/api/admin/practitioners/${editing.id}`, { method: 'PATCH', body });
      else await api('/api/admin/practitioners', { body });
      setEditing(null);
      toast('Practitioner saved');
      await practitioners.reload();
    } catch (e) {
      setFormError(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  }

  const patch = (p: Partial<Omit<PractitionerRow, 'id'>>) => setEditing((e) => (e ? { ...e, draft: { ...e.draft, ...p } } : e));
  const setDay = (key: string, on: boolean, start = 360, end = 1200) => {
    if (!editing) return;
    const next = { ...editing.draft.weekly_hours };
    if (on) next[key] = [{ start, end }];
    else delete next[key];
    patch({ weekly_hours: next });
  };

  if (practitioners.loading && !practitioners.data) return <Loading />;
  if (practitioners.data && !practitioners.data.ready) {
    return (
      <Notice tone="warn">
        <strong>Online booking needs one database step.</strong> The booking tables have not been created yet. Run the file <code>supabase/migrations/20261111000003_bookings.sql</code> in the Supabase SQL Editor, then reload this page. Until then customers see the booking-request form.
      </Notice>
    );
  }

  const list = practitioners.data?.practitioners ?? [];
  const colourOf = practitionerColours(list);
  const selected = selectedRow;
  const live = list.some((p) => p.active && Object.keys(p.weekly_hours ?? {}).length && p.service_ids.some((id) => bookable.some((s) => s.id === id && s.availability === 'available' && s.is_public)));

  return (
    <div className="mb-8 space-y-4">
      {toastNode}
      <Notice tone={live ? 'info' : 'warn'}>
        {live ? (
          <><strong>Online booking is live.</strong> Customers choose a service and a time at <a className="underline" href="/book" target="_blank" rel="noreferrer">/book</a> and the appointment is confirmed immediately – no action is needed from you.</>
        ) : (
          <><strong>Online booking is not live yet.</strong> Add at least one active practitioner with working hours and a service. A service can be booked online once it has a duration (set in Pricing &amp; Services) and is marked available.</>
        )}
      </Notice>

      {live && (
        <BookingLinks
          services={bookable.filter((s) => s.availability === 'available' && s.is_public && list.some((p) => p.active && Object.keys(p.weekly_hours ?? {}).length && p.service_ids.includes(s.id)))}
          toast={toast}
        />
      )}

      {appointments.error && <ErrorNote message={appointments.error} />}
      <div className="flex items-center gap-2" role="group" aria-label="Bookings view">
        <Button size="sm" variant={view === 'week' ? 'primary' : 'secondary'} aria-pressed={view === 'week'} onClick={() => setView('week')}>Week calendar</Button>
        <Button size="sm" variant={view === 'list' ? 'primary' : 'secondary'} aria-pressed={view === 'list'} onClick={() => setView('list')}>List</Button>
      </div>
      {view === 'week' && <WeekCalendar appointments={appointments.data?.appointments ?? []} timeOff={timeOff.data?.time_off ?? []} practitioners={list} onSelect={(a) => setSelectedId(a.id)} onMove={can('bookings:write') ? move : undefined} onAdd={can('bookings:write') ? startAdd : undefined} />}
      {view === 'list' && <DataTable
        rows={rows}
        initialSort={{ key: 'when', dir: show === 'upcoming' ? 'asc' : 'desc' }}
        search={(a) => `${a.customer?.full_name ?? ''} ${a.customer?.email ?? ''} ${a.customer?.phone ?? ''} ${a.service_name} ${a.practitioner_name}`}
        empty="No online bookings to show."
        filters={
          <select aria-label="Show" className="rounded-md border border-line bg-white px-3 py-2 text-sm" value={show} onChange={(e) => setShow(e.target.value)}>
            <option value="upcoming">Upcoming</option>
            <option value="past">Past and cancelled</option>
            <option value="all">All</option>
          </select>
        }
        columns={[
          { key: 'when', header: 'When', sortValue: (a) => a.starts_at, render: (a) => <span className="whitespace-nowrap font-medium">{fmtDate(a.starts_at)}</span> },
          { key: 'service', header: 'Service', render: (a) => a.service_name },
          { key: 'with', header: 'With', render: (a) => <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full" style={{ background: colourOf.get(a.practitioner_id) }} aria-hidden="true" />{a.practitioner_name}</span> },
          { key: 'customer', header: 'Customer', render: (a) => (a.customer ? <span><span className="font-medium">{a.customer.full_name}</span><span className="block text-xs text-muted">{[a.customer.phone, a.customer.email].filter(Boolean).join(' · ')}</span>{a.notes && <span className="block max-w-xs text-xs text-muted">Note: {a.notes}</span>}</span> : '–') },
          { key: 'price', header: 'Price', sortValue: (a) => a.charge_cents ?? -1, render: (a) => (a.charge_cents == null ? <span className="text-muted">On enquiry</span> : <span className="whitespace-nowrap tabular-nums">{money(a.charge_cents)}{a.final_price_cents != null && a.list_price_cents != null && a.final_price_cents !== a.list_price_cents && <span className="ml-1 text-xs text-muted line-through">{money(a.list_price_cents)}</span>}{a.paid_method && <Badge tone="green" className="ml-1.5">Paid · {PAY_LABEL[a.paid_method]}</Badge>}</span>) },
          { key: 'status', header: 'Status', render: (a) => <Badge tone={STATUS_TONE[a.status] ?? 'neutral'}>{label(a.status)}</Badge> },
          {
            key: 'actions',
            header: '',
            render: (a) =>
              can('bookings:write') && a.status === 'confirmed' ? (
                <span className="flex flex-wrap gap-1.5">
                  <Button size="sm" variant="secondary" onClick={() => setStatus(a, 'completed')}>Completed</Button>
                  <Button size="sm" variant="secondary" onClick={() => setStatus(a, 'no_show')}>No-show</Button>
                  <Button size="sm" variant="danger" onClick={() => setStatus(a, 'cancelled')}>Cancel</Button>
                </span>
              ) : null,
          },
        ]}
      />}

      {practitioners.error && <ErrorNote message={practitioners.error} />}
      <Panel title="Practitioners" actions={can('services:write') ? <Button size="sm" onClick={() => { setFormError(null); setEditing({ id: null, draft: { ...blank } }); }}>Add practitioner</Button> : undefined}>
        {list.length === 0 ? (
          <p className="text-sm text-muted">No practitioners yet. Add the people customers can book with, the services they deliver and the hours they work.</p>
        ) : (
          <ul className="divide-y divide-line">
            {list.map((p) => (
              <li key={p.id} className="flex flex-wrap items-start justify-between gap-3 py-3">
                <div className="flex min-w-0 gap-3">
                  <span className="mt-1 h-4 w-4 shrink-0 rounded-full" style={{ background: colourOf.get(p.id) }} aria-hidden="true" />
                  <div className="min-w-0">
                  <p className="font-medium">{p.name} {p.title && <span className="font-normal text-muted">· {p.title}</span>} {!p.active && <Badge tone="neutral">Inactive</Badge>}</p>
                  <p className="mt-0.5 text-xs text-muted">{hoursSummary(p.weekly_hours ?? {})}</p>
                  <p className="mt-0.5 text-xs text-muted">{p.service_ids.length ? p.service_ids.map((id) => serviceName.get(id) ?? 'Removed service').join(', ') : 'No services assigned'}</p>
                  </div>
                </div>
                {can('services:write') && <Button size="sm" variant="secondary" onClick={() => { setFormError(null); setEditing({ id: p.id, draft: { name: p.name, title: p.title ?? '', service_ids: p.service_ids ?? [], weekly_hours: p.weekly_hours ?? {}, buffer_minutes: p.buffer_minutes, active: p.active, staff_member_id: p.staff_member_id ?? null, colour: p.colour ?? null } }); }}>Edit</Button>}
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <TimeOffPanel
        rows={timeOff.data?.time_off ?? []}
        ready={timeOff.data?.ready ?? true}
        practitioners={list.map((p) => ({ id: p.id, name: p.name, active: p.active }))}
        canWrite={can('bookings:write')}
        reload={async () => {
          await Promise.all([timeOff.reload(), appointments.reload()]);
        }}
        toast={toast}
        onOpenBooking={(id) => setSelectedId(id)}
      />

      <Drawer open={Boolean(adding)} onClose={() => setAdding(null)} title="Add a booking">
        {adding && (
          <div className="space-y-4 text-sm">
            <p className="text-xs text-muted">{emailReady ? 'The customer is emailed a confirmation if you enter their email address.' : 'Customer emails are not set up yet, so no confirmation will be sent – let the customer know yourself.'}</p>
            <label className="block">
              <span className="font-medium">Practitioner</span>
              <select className="mt-1 w-full rounded-md border border-line bg-white px-3 py-2" value={adding.practitioner_id} onChange={(e) => patchAdd({ practitioner_id: e.target.value })}>
                {activePractitioners.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
              </select>
            </label>
            <label className="block">
              <span className="font-medium">Service</span>
              <select className="mt-1 w-full rounded-md border border-line bg-white px-3 py-2" value={adding.service_id} onChange={(e) => chooseService(e.target.value)}>
                <option value="">Other (type below)</option>
                {allServices.filter((x) => x.category !== 'academy').map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
              </select>
            </label>
            {!adding.service_id && (
              <label className="block">
                <span className="font-medium">What is the booking for?</span>
                <input className="mt-1 w-full rounded-md border border-line px-3 py-2" maxLength={160} value={adding.service_name} onChange={(e) => patchAdd({ service_name: e.target.value })} />
                {addError?.fields.service_name && <span className="mt-1 block text-xs text-danger">{addError.fields.service_name}</span>}
              </label>
            )}
            <div className="flex flex-wrap gap-3">
              <label className="block"><span className="font-medium">Day</span><input type="date" className="mt-1 block rounded-md border border-line px-2 py-2" value={adding.date} onChange={(e) => patchAdd({ date: e.target.value })} /></label>
              <label className="block"><span className="font-medium">Start</span><input type="time" step={900} className="mt-1 block rounded-md border border-line px-2 py-2" value={adding.time} onChange={(e) => patchAdd({ time: e.target.value })} /></label>
              <label className="block"><span className="font-medium">Minutes</span><input type="number" min={5} max={480} step={5} className="mt-1 block w-24 rounded-md border border-line px-2 py-2" value={adding.duration} onChange={(e) => patchAdd({ duration: e.target.value })} /></label>
            </div>
            {addError?.fields.duration_minutes && <p className="text-xs text-danger">{addError.fields.duration_minutes}</p>}
            <div className="rounded-md border border-line p-3">
              <label className="block">
                <span className="font-medium">Repeat</span>
                <select className="mt-1 block w-full rounded-md border border-line px-2 py-2" value={adding.repeat_every} onChange={(e) => patchAdd({ repeat_every: e.target.value })}>
                  <option value="">Doesn’t repeat</option>
                  <option value="1">Every week</option>
                  <option value="2">Every 2 weeks</option>
                  <option value="3">Every 3 weeks</option>
                  <option value="4">Every 4 weeks</option>
                </select>
              </label>
              {adding.repeat_every && (
                <>
                  <div className="mt-2 flex flex-wrap items-center gap-3">
                    <label className="flex items-center gap-2">
                      <input type="radio" className="accent-royal" checked={adding.repeat_mode === 'count'} onChange={() => patchAdd({ repeat_mode: 'count' })} />
                      <span>For</span>
                      <input type="number" min={2} max={MAX_REPEATS} className="w-16 rounded-md border border-line px-2 py-1.5" value={adding.repeat_count} onChange={(e) => patchAdd({ repeat_mode: 'count', repeat_count: e.target.value })} />
                      <span>sessions</span>
                    </label>
                    <label className="flex items-center gap-2">
                      <input type="radio" className="accent-royal" checked={adding.repeat_mode === 'until'} onChange={() => patchAdd({ repeat_mode: 'until' })} />
                      <span>Until</span>
                      <input type="date" min={adding.date} className="rounded-md border border-line px-2 py-1.5" value={adding.repeat_until} onChange={(e) => patchAdd({ repeat_mode: 'until', repeat_until: e.target.value })} />
                    </label>
                  </div>
                  {(() => {
                    const d = repeatDates(adding.date, Number(adding.repeat_every), adding.repeat_mode, Number(adding.repeat_count) || 0, adding.repeat_until);
                    if (d.length > MAX_REPEATS) return <p className="mt-2 text-xs text-danger">That’s more than {MAX_REPEATS} bookings – choose an earlier end date.</p>;
                    if (d.length < 2) return <p className="mt-2 text-xs text-muted">{adding.repeat_mode === 'until' ? 'Choose an end date after the first booking.' : 'Choose 2 or more sessions.'}</p>;
                    return (
                      <p className="mt-2 text-xs text-muted">
                        Makes <strong className="text-charcoal">{d.length} bookings</strong>, same time: {shortDay(d[0])}, {shortDay(d[1])}{d.length > 2 ? ` … ${shortDay(d[d.length - 1])}` : ''}. Any that clash with another booking are skipped and listed. The customer gets one email with every date.
                      </p>
                    );
                  })()}
                  {(addError?.fields['repeat'] || addError?.fields['repeat.count'] || addError?.fields['repeat.until']) && <p className="mt-1 text-xs text-danger">{addError.fields['repeat'] ?? addError.fields['repeat.count'] ?? addError.fields['repeat.until']}</p>}
                </>
              )}
            </div>
            {adding.customer_id ? (
              <p className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-sky/40 bg-sky-100/60 px-3 py-2 text-royal-800">
                <span>Booking for an existing client – their history stays on one record.</span>
                <Button size="sm" variant="ghost" onClick={() => patchAdd({ customer_id: '', full_name: '', email: '', phone: '' })}>Not them</Button>
              </p>
            ) : (
              <div className="relative">
                <label className="block">
                  <span className="font-medium">Find an existing client</span>
                  <input className="mt-1 w-full rounded-md border border-line px-3 py-2" autoComplete="off" placeholder="Search by name, email or mobile" value={clientQuery} onChange={(e) => setClientQuery(e.target.value)} />
                </label>
                {clientHits.length > 0 && (
                  <ul className="absolute z-10 mt-1 max-h-64 w-full overflow-y-auto rounded-md border border-line bg-white shadow-lg">
                    {clientHits.map((c) => (
                      <li key={c.id}>
                        <button type="button" className="block w-full px-3 py-2 text-left hover:bg-mist" onClick={() => pickClient(c)}>
                          <span className="font-medium">{c.full_name}</span>
                          <span className="block text-xs text-muted">{[c.email, c.phone].filter(Boolean).join(' · ')}{c.visits ? ` · ${c.visits} visit${c.visits === 1 ? '' : 's'}` : ''}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                {clientQuery.trim().length >= 2 && clientHits.length === 0 && <p className="mt-1 text-xs text-muted">No match – enter their details below to add them as a new client.</p>}
              </div>
            )}
            <label className="block">
              <span className="font-medium">Customer name</span>
              <input className="mt-1 w-full rounded-md border border-line px-3 py-2" autoComplete="off" value={adding.full_name} onChange={(e) => patchAdd({ full_name: e.target.value })} />
              {addError?.fields.full_name && <span className="mt-1 block text-xs text-danger">{addError.fields.full_name}</span>}
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block">
                <span className="font-medium">Email</span>
                <input type="email" className="mt-1 w-full rounded-md border border-line px-3 py-2" autoComplete="off" value={adding.email} onChange={(e) => patchAdd({ email: e.target.value })} />
                {addError?.fields.email && <span className="mt-1 block text-xs text-danger">{addError.fields.email}</span>}
              </label>
              <label className="block">
                <span className="font-medium">Mobile</span>
                <input type="tel" className="mt-1 w-full rounded-md border border-line px-3 py-2" autoComplete="off" value={adding.phone} onChange={(e) => patchAdd({ phone: e.target.value })} />
                {addError?.fields.phone && <span className="mt-1 block text-xs text-danger">{addError.fields.phone}</span>}
              </label>
            </div>
            <div className="rounded-lg border border-line p-3">
              <div className="flex flex-wrap items-end gap-3">
                <label className="block">
                  <span className="font-medium">Price to charge ($)</span>
                  <input type="number" min={0} step="0.01" inputMode="decimal" className="mt-1 block w-32 rounded-md border border-line px-3 py-2" placeholder="List price" value={adding.price} onChange={(e) => patchAdd({ price: e.target.value })} />
                </label>
                {adding.list_price !== '' && (
                  <div className="flex flex-wrap gap-1.5 pb-1">
                    {[10, 15, 20, 50].map((pct) => (
                      <Button key={pct} size="sm" variant="secondary" onClick={() => addPercent(pct)}>{pct}% off</Button>
                    ))}
                  </div>
                )}
              </div>
              {adding.list_price !== '' && (
                <p className="mt-1 text-xs text-muted">
                  List price ${adding.list_price}
                  {addDiscounted && <> · <strong className="text-charcoal">{discountText(Math.round(Number(adding.list_price) * 100), Math.round(Number(adding.price) * 100))}</strong></>}
                </p>
              )}
              {addDiscounted && (
                <label className="mt-2 block">
                  <span className="font-medium">Reason for discount <span className="text-danger">*</span></span>
                  <input className="mt-1 w-full rounded-md border border-line px-3 py-2" maxLength={300} placeholder="e.g. Club member, 10-pack, staff family" value={adding.price_note} onChange={(e) => patchAdd({ price_note: e.target.value })} />
                  {addError?.fields.price_note && <span className="mt-1 block text-xs text-danger">{addError.fields.price_note}</span>}
                </label>
              )}
              {adding.repeat_every && addDiscounted && <p className="mt-1 text-xs text-muted">The discounted price applies to every session in the repeating booking.</p>}
            </div>
            <label className="block">
              <span className="font-medium">Note (optional)</span>
              <textarea rows={2} maxLength={1000} className="mt-1 w-full rounded-md border border-line px-3 py-2" value={adding.notes} onChange={(e) => patchAdd({ notes: e.target.value })} />
            </label>
            {addError && <p className="text-danger" role="alert">{addError.message}</p>}
            <div className="flex gap-2">
              <Button disabled={addSaving || adding.full_name.trim().length < 2 || !adding.date || !adding.time || (addDiscounted && !adding.price_note.trim())} onClick={submitAdd}>{addSaving ? 'Adding…' : 'Add booking'}</Button>
              <Button variant="secondary" onClick={() => setAdding(null)}>Cancel</Button>
            </div>
          </div>
        )}
      </Drawer>

      <Drawer open={Boolean(selected)} onClose={() => setSelectedId(null)} title={selected?.customer?.full_name ?? 'Booking'}>
        {selected && (
          <div className="space-y-5">
            <KV
              items={[
                ['When', `${fmtDate(selected.starts_at)} – ${new Intl.DateTimeFormat('en-AU', { timeZone: 'Australia/Melbourne', hour: 'numeric', minute: '2-digit' }).format(new Date(selected.ends_at))}`],
                ['Service', selected.service_name],
                ['With', <span key="w" className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full" style={{ background: colourOf.get(selected.practitioner_id) }} aria-hidden="true" />{selected.practitioner_name}</span>],
                ['Status', <Badge key="s" tone={STATUS_TONE[selected.status] ?? 'neutral'}>{label(selected.status)}</Badge>],
                ['Mobile', selected.customer?.phone ? <a key="p" className="text-royal underline" href={`tel:${selected.customer.phone.replace(/\s/g, '')}`}>{selected.customer.phone}</a> : '–'],
                ['Email', selected.customer?.email ? <a key="e" className="text-royal underline" href={`mailto:${selected.customer.email}`}>{selected.customer.email}</a> : '–'],
                ['Client record', <a key="cr" className="text-royal underline" href={`/admin/clients?id=${selected.customer_id}`}>Open history, health form and notes</a>],
                ['Customer note', selected.notes ?? '–'],
                [
                  'Price',
                  selected.charge_cents == null ? (
                    'On enquiry – no price set'
                  ) : (
                    <span key="pr">
                      <strong>{money(selected.charge_cents)}</strong>
                      {selected.final_price_cents != null && selected.list_price_cents != null && selected.final_price_cents !== selected.list_price_cents && (
                        <span className="text-muted"> (list price {money(selected.list_price_cents)}{selected.price_note ? ` · ${selected.price_note}` : ''})</span>
                      )}
                    </span>
                  ),
                ],
              ]}
            />
            {can('bookings:write') && selected.status === 'confirmed' && (
              <fieldset className="rounded-lg border border-line p-4 text-sm">
                <legend className="px-1 font-medium">Move this booking</legend>
                <div className="flex flex-wrap items-end gap-2">
                  <label className="block"><span className="text-xs text-muted">Day</span><input type="date" className="mt-1 block rounded-md border border-line px-2 py-1.5" value={moveDate} onChange={(e) => setMoveDate(e.target.value)} /></label>
                  <label className="block"><span className="text-xs text-muted">Start time</span><input type="time" step={900} className="mt-1 block rounded-md border border-line px-2 py-1.5" value={moveTime} onChange={(e) => setMoveTime(e.target.value)} /></label>
                  <Button size="sm" variant="secondary" disabled={!moveDate || !moveTime} onClick={() => move(selected, moveDate, Number(moveTime.slice(0, 2)) * 60 + Number(moveTime.slice(3, 5)))}>Move</Button>
                </div>
                <p className="mt-2 text-xs text-muted">You can also drag the booking on the week calendar. {willTell(selected)}</p>
              </fieldset>
            )}
            {can('bookings:write') && selected.status !== 'cancelled' && (
              <fieldset className="rounded-lg border border-line p-4 text-sm">
                <legend className="px-1 font-medium">Price and discount</legend>
                <p className="text-xs text-muted">List price: {money(selected.list_price_cents) ?? 'on enquiry'}</p>
                {selected.list_price_cents != null && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {[10, 15, 20, 50].map((pct) => (
                      <Button key={pct} size="sm" variant="secondary" onClick={() => applyPercent(selected, pct)}>{pct}% off</Button>
                    ))}
                  </div>
                )}
                {(() => {
                  const cents = priceInput === '' || Number.isNaN(Number(priceInput)) ? null : Math.round(Number(priceInput) * 100);
                  const changed = cents != null && selected.list_price_cents != null && cents !== selected.list_price_cents;
                  const text = discountText(selected.list_price_cents, cents);
                  return (
                    <>
                      <div className="mt-3 flex flex-wrap items-end gap-2">
                        <label className="block"><span className="text-xs text-muted">Price to charge ($)</span><input type="number" min={0} step="0.01" inputMode="decimal" className="mt-1 block w-28 rounded-md border border-line px-2 py-1.5" value={priceInput} onChange={(e) => setPriceInput(e.target.value)} /></label>
                        <label className="block min-w-0 flex-1">
                          <span className="text-xs text-muted">Reason for discount {changed && <span className="text-danger">*</span>}</span>
                          <input className={`mt-1 block w-full rounded-md border px-2 py-1.5 ${changed && !priceNote.trim() ? 'border-danger/60' : 'border-line'}`} maxLength={300} placeholder="e.g. Club member, 10-pack, staff family" value={priceNote} onChange={(e) => setPriceNote(e.target.value)} />
                        </label>
                      </div>
                      {text && <p className="mt-1 text-xs font-medium text-charcoal">{text}</p>}
                      <div className="mt-3 flex flex-wrap gap-2">
                        <Button size="sm" disabled={cents == null || cents < 0 || (changed && !priceNote.trim())} onClick={() => savePrice(selected, cents!)}>Save price</Button>
                        {selected.final_price_cents != null && <Button size="sm" variant="secondary" onClick={() => savePrice(selected, null)}>Reset to list price</Button>}
                      </div>
                    </>
                  );
                })()}
                <p className="mt-2 text-xs text-muted">This records what you will charge – the reason shows on the booking and the discounted price is what the revenue reports count.</p>
              </fieldset>
            )}
            {can('bookings:write') && (selected.status !== 'cancelled' || selected.paid_at) && (
              <fieldset className="rounded-lg border border-line p-4 text-sm">
                <legend className="px-1 font-medium">Payment</legend>
                {selected.paid_at && selected.paid_method ? (
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p>
                      <Badge tone="green">Paid</Badge> <strong>{money(selected.paid_cents ?? 0)}</strong> by {PAY_LABEL[selected.paid_method].toLowerCase()}
                      <span className="text-muted"> · {fmtDate(selected.paid_at)}{selected.paid_by ? ` · ${selected.paid_by}` : ''}</span>
                    </p>
                    <Button size="sm" variant="secondary" onClick={() => savePayment(selected, null)}>Undo</Button>
                  </div>
                ) : (
                  <>
                    <div className="flex flex-wrap items-end gap-2">
                      <label className="block"><span className="text-xs text-muted">Amount paid ($)</span><input type="number" min={0} step="0.01" inputMode="decimal" className="mt-1 block w-28 rounded-md border border-line px-2 py-1.5" value={payAmount} onChange={(e) => setPayAmount(e.target.value)} /></label>
                      <span className="pb-2 text-xs text-muted">Paid by:</span>
                      {PAY_METHODS.map((m) => (
                        <Button key={m} size="sm" variant={m === 'cash' || m === 'card' ? 'primary' : 'secondary'} onClick={() => savePayment(selected, m)}>{PAY_LABEL[m]}</Button>
                      ))}
                    </div>
                    <p className="mt-2 text-xs text-muted">Mark it when the client pays. Card = the clinic&apos;s card machine. Online = paid on the website, which is already counted from the online payment, so it isn&apos;t added twice.</p>
                  </>
                )}
              </fieldset>
            )}
            {selected.series_id && (() => {
              const series = (appointments.data?.appointments ?? []).filter((x) => x.series_id === selected.series_id).sort((p, q) => p.starts_at.localeCompare(q.starts_at));
              const later = series.filter((x) => x.starts_at > selected.starts_at && x.status === 'confirmed').length;
              return (
                <p className="rounded-md border border-sky/40 bg-sky-100/60 px-3 py-2 text-sm text-royal-800">
                  ↻ Repeating booking: session {series.findIndex((x) => x.id === selected.id) + 1} of {series.length}
                  {later ? ` · ${later} more booked after this one` : ' · this is the last one'}.
                </p>
              );
            })()}
            {can('bookings:write') && selected.status === 'confirmed' && (
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="secondary" onClick={() => setStatus(selected, 'completed')}>Mark completed</Button>
                <Button size="sm" variant="secondary" onClick={() => setStatus(selected, 'no_show')}>Mark no-show</Button>
                <Button size="sm" variant="danger" onClick={() => setStatus(selected, 'cancelled')}>{selected.series_id ? 'Cancel this one' : 'Cancel booking'}</Button>
                {selected.series_id && (appointments.data?.appointments ?? []).some((x) => x.series_id === selected.series_id && x.starts_at > selected.starts_at && x.status === 'confirmed') && (
                  <Button size="sm" variant="danger" onClick={() => cancelFollowing(selected)}>Cancel this and all later ones</Button>
                )}
              </div>
            )}
          </div>
        )}
      </Drawer>

      <Drawer open={Boolean(editing)} onClose={() => setEditing(null)} title={editing?.id ? 'Edit practitioner' : 'Add practitioner'}>
        {editing && (
          <div className="space-y-5 text-sm">
            <label className="block">
              <span className="font-medium">Name</span>
              <input className="mt-1 w-full rounded-md border border-line px-3 py-2" value={editing.draft.name} onChange={(e) => patch({ name: e.target.value })} />
            </label>
            <label className="block">
              <span className="font-medium">Title shown to customers (optional)</span>
              <input className="mt-1 w-full rounded-md border border-line px-3 py-2" placeholder="e.g. Remedial massage therapist" value={editing.draft.title ?? ''} onChange={(e) => patch({ title: e.target.value })} />
            </label>

            <fieldset>
              <legend className="font-medium">Working hours (Melbourne time)</legend>
              <p className="mt-0.5 text-xs text-muted">Customers can only book inside these hours.</p>
              <div className="mt-2 space-y-2">
                {DAYS.map(([key, name]) => {
                  const w = editing.draft.weekly_hours[key]?.[0];
                  return (
                    <div key={key} className="flex flex-wrap items-center gap-2">
                      <label className="flex w-32 items-center gap-2">
                        <input type="checkbox" className="accent-royal" checked={Boolean(w)} onChange={(e) => setDay(key, e.target.checked)} /> {name}
                      </label>
                      {w && (
                        <>
                          <input type="time" aria-label={`${name} start`} step={1800} className="rounded-md border border-line px-2 py-1" value={toTime(w.start)} onChange={(e) => e.target.value && setDay(key, true, toMinutes(e.target.value), w.end)} />
                          <span>to</span>
                          <input type="time" aria-label={`${name} finish`} step={1800} className="rounded-md border border-line px-2 py-1" value={toTime(w.end)} onChange={(e) => e.target.value && setDay(key, true, w.start, toMinutes(e.target.value))} />
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            </fieldset>

            <fieldset>
              <legend className="font-medium">Services this person can be booked for</legend>
              <p className="mt-0.5 text-xs text-muted">Only services with a duration are listed. Set durations in Pricing &amp; Services.</p>
              <div className="mt-2 space-y-1.5">
                {bookable.length === 0 && <p className="text-xs text-muted">No services have a duration yet.</p>}
                {bookable.map((s) => (
                  <label key={s.id} className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      className="accent-royal"
                      checked={editing.draft.service_ids.includes(s.id)}
                      onChange={(e) => patch({ service_ids: e.target.checked ? [...editing.draft.service_ids, s.id] : editing.draft.service_ids.filter((id) => id !== s.id) })}
                    />
                    {s.name} <span className="text-xs text-muted">({s.duration_minutes} min)</span>
                  </label>
                ))}
              </div>
            </fieldset>

            <label className="block">
              <span className="font-medium">Gap kept free after each appointment (minutes)</span>
              <input type="number" min={0} max={120} step={5} className="mt-1 w-28 rounded-md border border-line px-3 py-2" value={editing.draft.buffer_minutes} onChange={(e) => patch({ buffer_minutes: Math.max(0, Math.min(120, Number(e.target.value) || 0)) })} />
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" className="accent-royal" checked={editing.draft.active} onChange={(e) => patch({ active: e.target.checked })} /> Available for online booking
            </label>
            <label className="block">
              <span className="font-medium">Same person in the Staff Planner</span>
              <select className="mt-1 block w-full rounded-md border border-line px-3 py-2" value={editing.draft.staff_member_id ?? ''} onChange={(e) => patch({ staff_member_id: e.target.value || null })}>
                <option value="">Not linked</option>
                {(staffList.data?.staff ?? []).filter((s) => s.active || s.id === editing.draft.staff_member_id).map((s) => (
                  <option key={s.id} value={s.id}>{s.full_name}</option>
                ))}
              </select>
              <span className="mt-1 block text-xs text-muted">Linking lets this practitioner (when they sign in to the dashboard) read the pre-visit health forms and notes of the clients they see. Managers can always see them.</span>
            </label>
            <fieldset>
              <legend className="font-medium">Calendar colour</legend>
              <p className="mt-0.5 text-xs text-muted">Their bookings are shaded in this colour on the Bookings calendar.</p>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <button type="button" onClick={() => patch({ colour: null })} className={`rounded-full border px-3 py-1 text-xs ${!editing.draft.colour ? 'border-charcoal bg-charcoal text-white' : 'border-line bg-white'}`}>Automatic</button>
                {PRACTITIONER_COLOURS.map((c) => (
                  <button key={c} type="button" aria-label={`Colour ${c}`} aria-pressed={editing.draft.colour === c} onClick={() => patch({ colour: c })} className={`h-7 w-7 rounded-full border-2 ${editing.draft.colour === c ? 'border-charcoal ring-2 ring-charcoal/30' : 'border-white shadow'}`} style={{ background: c }} />
                ))}
                <label className="ml-1 inline-flex items-center gap-1 text-xs text-muted">
                  Other
                  <input type="color" className="h-7 w-9 cursor-pointer rounded border border-line" value={editing.draft.colour ?? '#14519C'} onChange={(e) => patch({ colour: e.target.value })} />
                </label>
              </div>
            </fieldset>

            {formError && <p className="text-danger" role="alert">{formError}</p>}
            <div className="flex gap-2">
              <Button disabled={saving || editing.draft.name.trim().length < 2} onClick={save}>{saving ? 'Saving…' : 'Save practitioner'}</Button>
              <Button variant="secondary" onClick={() => setEditing(null)}>Cancel</Button>
            </div>
          </div>
        )}
      </Drawer>
    </div>
  );
}

/**
 * Links to send customers so they can book themselves: the booking page, or the booking
 * page with one service already chosen (/book?service=<slug>).
 */
function BookingLinks({ services, toast }: { services: ServiceRow[]; toast: (t: string, tone?: 'ok' | 'err') => void }) {
  const [open, setOpen] = useState(false);
  const [pick, setPick] = useState('');
  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://www.asparc.com.au';
  const chosen = services.find((x) => x.id === pick);
  const url = chosen?.slug ? `${origin}/book?service=${chosen.slug}` : `${origin}/book`;
  const what = chosen ? chosen.name : 'a session';
  const message = `Hi! You can book ${what} with ASPARC online here – pick a time that suits and you're confirmed straight away: ${url}`;
  async function copy(text: string, done: string) {
    try {
      await navigator.clipboard.writeText(text);
      toast(done);
    } catch {
      toast('Copy failed – select the link and copy it', 'err');
    }
  }
  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';
  const pill = 'inline-flex items-center rounded-md border border-line bg-white px-3 py-1.5 text-sm font-medium hover:border-royal hover:text-royal';
  return (
    <Panel
      title="Send customers a booking link"
      actions={<Button size="sm" variant={open ? 'secondary' : 'primary'} onClick={() => setOpen((v) => !v)}>{open ? 'Hide' : 'Get a link'}</Button>}
    >
      {!open ? (
        <p className="text-sm text-muted">
          Customers book themselves at <a className="text-royal underline" href="/book" target="_blank" rel="noreferrer">{origin.replace(/^https?:\/\//, '')}/book</a>. Get a link to text, email or post – for any service or one in particular.
        </p>
      ) : (
        <div className="space-y-3 text-sm">
          <label className="block">
            <span className="font-medium">Service</span>
            <select className="mt-1 block w-full rounded-md border border-line px-3 py-2 sm:w-96" value={pick} onChange={(e) => setPick(e.target.value)}>
              <option value="">Any service – customer chooses</option>
              {services.map((x) => (
                <option key={x.id} value={x.id}>{x.name}</option>
              ))}
            </select>
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <code className="min-w-0 flex-1 break-all rounded bg-mist px-2 py-1.5 text-xs">{url}</code>
            <Button size="sm" onClick={() => copy(url, 'Booking link copied')}>Copy link</Button>
          </div>
          <div className="flex flex-wrap gap-2">
            {canShare && (
              <Button size="sm" variant="secondary" onClick={() => navigator.share({ title: 'Book with ASPARC', text: message.replace(` ${url}`, ''), url }).catch(() => undefined)}>
                Share…
              </Button>
            )}
            <a className={pill} href={`sms:?&body=${encodeURIComponent(message)}`}>Text message</a>
            <a className={pill} href={`https://wa.me/?text=${encodeURIComponent(message)}`} target="_blank" rel="noopener noreferrer">WhatsApp</a>
            <a className={pill} href={`mailto:?subject=${encodeURIComponent('Book your ASPARC session online')}&body=${encodeURIComponent(message)}`}>Email</a>
            <Button size="sm" variant="ghost" onClick={() => copy(message, 'Message copied')}>Copy message</Button>
            <a className={pill} href={url} target="_blank" rel="noreferrer">Open booking page ↗</a>
          </div>
          <p className="text-xs text-muted">The link always shows your live times and prices. Bookings made through it are confirmed straight away and the customer gets their pre-visit form if it&apos;s their first visit.</p>
        </div>
      )}
    </Panel>
  );
}
