import { z } from 'zod';
import { db } from '../db';
import { TIME_OFF_LABELS, TIME_OFF_REASONS, type Appointment, type Practitioner, type PractitionerTimeOff } from '../db/types';
import { addDays, formatMelbourne, melbourneDate, melbourneMidnightUtc, offsetMinutes } from '../time/melbourne';

/**
 * Time off: leave, sick days, courses, public holidays.
 * A block covers whole days (one day, a week, a month…) or part of one day, for one
 * practitioner or for everyone (practitioner_id null = clinic closed).
 * Online booking never offers a time inside a block, and staff can't book or move a
 * booking into one. Bookings already made are left as they are – adding time off
 * returns the ones that clash so staff can move or cancel them (and tell the client).
 * Whole-day leave entered in the Staff Planner for the same person blocks bookings too.
 */

const ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Choose a date');
const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Choose a time');
const toMinutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

/** Melbourne wall-clock time → UTC (daylight-saving safe). Same rule as online booking. */
function localToUtc(day: string, minutes: number): Date {
  const [y, m, d] = day.split('-').map(Number);
  const guess = Date.UTC(y, m - 1, d, 0, minutes);
  let t = guess - offsetMinutes(new Date(guess)) * 60000;
  t = guess - offsetMinutes(new Date(t)) * 60000;
  return new Date(t);
}

export const TimeOffInput = z
  .object({
    /** A practitioner's id, or 'all' for everyone (clinic closed). */
    practitioner_id: z.union([z.string().uuid(), z.literal('all')]),
    kind: z.enum(['days', 'hours']),
    start_date: ymd,
    /** Last day off (whole days). Same as start_date for a single day. */
    end_date: ymd.optional(),
    start_time: hhmm.optional(),
    end_time: hhmm.optional(),
    reason: z.enum(TIME_OFF_REASONS).default('leave'),
    note: z.string().trim().max(300).optional().nullable().transform((v) => v || null),
  })
  .superRefine((v, ctx) => {
    if (v.kind === 'days') {
      const end = v.end_date ?? v.start_date;
      if (end < v.start_date) ctx.addIssue({ code: 'custom', path: ['end_date'], message: 'The last day is before the first day' });
      if (end > addDays(v.start_date, 365)) ctx.addIssue({ code: 'custom', path: ['end_date'], message: 'Time off can be up to a year at a time' });
    } else {
      if (!v.start_time) ctx.addIssue({ code: 'custom', path: ['start_time'], message: 'Choose a start time' });
      if (!v.end_time) ctx.addIssue({ code: 'custom', path: ['end_time'], message: 'Choose an end time' });
      if (v.start_time && v.end_time && toMinutes(v.end_time) <= toMinutes(v.start_time)) ctx.addIssue({ code: 'custom', path: ['end_time'], message: 'The end time is before the start time' });
    }
  });
export type TimeOffInputT = z.input<typeof TimeOffInput>;

/** The UTC span a request covers. */
export function spanOf(v: z.output<typeof TimeOffInput>): { starts_at: string; ends_at: string; all_day: boolean } {
  if (v.kind === 'days') {
    const last = v.end_date ?? v.start_date;
    return { starts_at: melbourneMidnightUtc(v.start_date).toISOString(), ends_at: melbourneMidnightUtc(addDays(last, 1)).toISOString(), all_day: true };
  }
  return { starts_at: localToUtc(v.start_date, toMinutes(v.start_time!)).toISOString(), ends_at: localToUtc(v.start_date, toMinutes(v.end_time!)).toISOString(), all_day: false };
}

/** "Mon 5 Jan – Fri 9 Jan" or "Tue 6 Jan, 1:00 pm – 3:00 pm". */
export function describeTimeOff(t: Pick<PractitionerTimeOff, 'starts_at' | 'ends_at' | 'all_day'>): string {
  const day = (iso: string | Date) => formatMelbourne(iso, { weekday: 'short', day: 'numeric', month: 'short' }).replace(',', '');
  const time = (iso: string) => formatMelbourne(iso, { hour: 'numeric', minute: '2-digit' });
  if (t.all_day) {
    const first = melbourneDate(new Date(t.starts_at));
    const last = addDays(melbourneDate(new Date(t.ends_at)), -1);
    return first === last ? day(t.starts_at) : `${day(t.starts_at)} – ${day(melbourneMidnightUtc(last))}`;
  }
  return `${day(t.starts_at)}, ${time(t.starts_at)} – ${time(t.ends_at)}`;
}

export const reasonLabel = (r: string) => TIME_OFF_LABELS[r as keyof typeof TIME_OFF_LABELS] ?? 'Time off';

/** A blocked span in epoch ms, with why (for messages). */
export interface Block {
  start: number;
  end: number;
  why: string;
}

/** Time-off rows that end after `fromIso`. Before the migration runs there are none. */
async function upcomingTimeOff(fromIso: string): Promise<PractitionerTimeOff[]> {
  try {
    return await db().list('practitioner_time_off', { range: { column: 'ends_at', gte: fromIso }, orderBy: 'starts_at', ascending: true, limit: 2000 });
  } catch (e) {
    if (/practitioner_time_off|PGRST205|does not exist|42P01/i.test(String(e))) return [];
    throw e;
  }
}

/**
 * Every blocked span from `fromIso` on, per practitioner: their own time off, clinic-wide
 * closures, and whole-day leave from the Staff Planner when the practitioner is linked to a staff member.
 */
export async function blocksByPractitioner(practitioners: Pick<Practitioner, 'id' | 'staff_member_id'>[], fromIso = new Date(Date.now() - 86400_000).toISOString()): Promise<Map<string, Block[]>> {
  const rows = await upcomingTimeOff(fromIso);
  const out = new Map<string, Block[]>();
  const linked = practitioners.filter((p) => p.staff_member_id);
  const leave = linked.length
    ? (await db().list('staff_leave', { range: { column: 'end_date', gte: fromIso.slice(0, 10) }, limit: 2000 }).catch(() => [])).filter((l) => linked.some((p) => p.staff_member_id === l.staff_id))
    : [];
  for (const p of practitioners) {
    const own = rows
      .filter((r) => r.practitioner_id === p.id || r.practitioner_id === null)
      .map((r) => ({ start: Date.parse(r.starts_at), end: Date.parse(r.ends_at), why: r.practitioner_id === null ? `the clinic is closed (${reasonLabel(r.reason)})` : reasonLabel(r.reason) }));
    const planner = leave
      .filter((l) => l.staff_id === p.staff_member_id)
      .map((l) => ({ start: melbourneMidnightUtc(l.start_date).getTime(), end: melbourneMidnightUtc(addDays(l.end_date, 1)).getTime(), why: 'leave (Staff Planner)' }));
    out.set(p.id, [...own, ...planner]);
  }
  return out;
}

export const blockAt = (blocks: Block[], start: number, end: number) => blocks.find((b) => b.start < end && b.end > start) ?? null;

/** Confirmed bookings that fall inside a time-off block (for the dashboard to flag). */
export async function clashingBookings(t: Pick<PractitionerTimeOff, 'practitioner_id' | 'starts_at' | 'ends_at'>): Promise<Appointment[]> {
  const repo = db();
  const appts = await repo.list('appointments', { range: { column: 'starts_at', lt: t.ends_at }, eq: { status: 'confirmed' }, limit: 5000 });
  return appts
    .filter((a) => (t.practitioner_id === null || a.practitioner_id === t.practitioner_id) && Date.parse(a.ends_at) > Date.parse(t.starts_at))
    .sort((a, b) => a.starts_at.localeCompare(b.starts_at));
}

/** Adds time off (one row, or one clinic-wide row for 'all') and returns the bookings that clash. */
export async function addTimeOff(raw: unknown, actor: string) {
  const v = TimeOffInput.parse(raw);
  const repo = db();
  if (v.practitioner_id !== 'all' && !(await repo.get('practitioners', v.practitioner_id))) throw Object.assign(new Error('Practitioner not found'), { status: 404 });
  const span = spanOf(v);
  const row = await repo.insert('practitioner_time_off', {
    practitioner_id: v.practitioner_id === 'all' ? null : v.practitioner_id,
    ...span,
    reason: v.reason,
    note: v.note,
    created_by: actor,
  });
  const clashes = await clashingBookings(row);
  return { time_off: row, clashes };
}

/** Upcoming time off for the dashboard, with each block's clashing bookings. */
export async function listTimeOff(now = new Date()) {
  const rows = await upcomingTimeOff(new Date(now.getTime() - 86400_000).toISOString());
  const out = [];
  for (const r of rows) out.push({ ...r, label: describeTimeOff(r), reason_label: reasonLabel(r.reason), clashes: (await clashingBookings(r)).map((a) => ({ id: a.id, starts_at: a.starts_at, service_name: a.service_name, practitioner_id: a.practitioner_id })) });
  return out;
}
