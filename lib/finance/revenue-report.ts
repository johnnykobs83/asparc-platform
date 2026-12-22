import { z } from 'zod';
import { db } from '../db';
import { netCents, PAY_METHODS, PAY_METHOD_LABELS, REVENUE_AREAS, REVENUE_AREA_LABELS, type PayMethod, type RevenueArea, type Service } from '../db/types';
import { HttpError } from '../http/respond';
import { addDays, melbourneDate } from '../time/melbourne';

/**
 * Revenue reports: what actually came in, by day, week, month, calendar year or financial year,
 * split by area (clinic bookings, Academy, clubs, other work) and by how it was paid
 * (cash, card, online, bank transfer). Only real records are counted – nothing is estimated:
 *
 *   - bookings staff marked paid in cash, by card or by bank transfer (clinic)
 *   - online payments recorded from Stripe, and bank transfers staff ticked off
 *   - club invoice payments (Club Billing)
 *   - one-off income staff entered by hand
 *
 * A booking marked "paid online" isn't counted again: the online payment record carries it.
 * A Stripe invoice that belongs to a club invoice is counted once, from the club invoice.
 */

export const PERIODS = ['day', 'week', 'month', 'year', 'fy'] as const;
export type Period = (typeof PERIODS)[number];

const ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
export const ReportQuery = z.object({
  period: z.enum(PERIODS).default('month'),
  from: ymd.optional(),
  to: ymd.optional(),
  area: z.enum(['all', ...REVENUE_AREAS]).default('all'),
  method: z.enum(['all', ...PAY_METHODS]).default('all'),
});
export type ReportQuery = z.infer<typeof ReportQuery>;

export interface RevenueLine {
  date: string;
  area: RevenueArea;
  method: PayMethod;
  amount_cents: number;
  description: string;
  source: 'booking' | 'online' | 'invoice' | 'income';
  ref: string;
}

type Split<K extends string> = Record<K, number>;
const zero = <K extends string>(keys: readonly K[]) => Object.fromEntries(keys.map((k) => [k, 0])) as Split<K>;

/* ------------------------------------------------------------------ periods */

const weekdayOf = (d: string) => (new Date(`${d}T00:00:00Z`).getUTCDay() + 6) % 7; // 0 = Monday
const mondayOf = (d: string) => addDays(d, -weekdayOf(d));
const fyOf = (d: string) => (Number(d.slice(5, 7)) >= 7 ? Number(d.slice(0, 4)) + 1 : Number(d.slice(0, 4))); // FY ending 30 June

export function bucketKey(period: Period, d: string): string {
  if (period === 'day') return d;
  if (period === 'week') return mondayOf(d);
  if (period === 'month') return d.slice(0, 7);
  if (period === 'year') return d.slice(0, 4);
  return `FY${fyOf(d)}`;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const dayLabel = (d: string) => `${DAYS[weekdayOf(d)]} ${Number(d.slice(8, 10))} ${MONTHS[Number(d.slice(5, 7)) - 1]}`;

export function bucketLabel(period: Period, key: string): string {
  if (period === 'day') return dayLabel(key);
  if (period === 'week') return `Week of ${dayLabel(key)}`;
  if (period === 'month') return `${MONTHS[Number(key.slice(5, 7)) - 1]} ${key.slice(0, 4)}`;
  if (period === 'year') return key;
  const end = Number(key.slice(2));
  return `FY ${end - 1}–${String(end).slice(2)}`;
}

/** The default range for a period, ending today: 30 days, 12 weeks, 12 months, 3 years or 3 financial years. */
export function defaultRange(period: Period, today = melbourneDate()): { from: string; to: string } {
  if (period === 'day') return { from: addDays(today, -29), to: today };
  if (period === 'week') return { from: addDays(mondayOf(today), -77), to: today };
  if (period === 'month') {
    const y = Number(today.slice(0, 4));
    const m = Number(today.slice(5, 7));
    const start = new Date(Date.UTC(y, m - 12, 1)).toISOString().slice(0, 10);
    return { from: start, to: today };
  }
  if (period === 'year') return { from: `${Number(today.slice(0, 4)) - 2}-01-01`, to: today };
  return { from: `${fyOf(today) - 3}-07-01`, to: today };
}

/** Every bucket from `from` to `to`, so quiet days and months still show (as $0). */
function bucketKeys(period: Period, from: string, to: string): string[] {
  const keys: string[] = [];
  for (let d = from, n = 0; d <= to && n < 6000; d = addDays(d, 1), n++) {
    const k = bucketKey(period, d);
    if (keys[keys.length - 1] !== k) keys.push(k);
  }
  return keys;
}

/* ------------------------------------------------------------------ collecting */

const safe = async <T>(p: Promise<T[]>): Promise<T[]> => {
  try {
    return await p;
  } catch (e) {
    // A table that doesn't exist yet (migration not applied) just has nothing to count.
    if (/PGRST205|PGRST204|42P01|42703|does not exist|column|schema cache/i.test(String(e))) return [];
    throw e;
  }
};
const dateOf = (iso: string) => melbourneDate(new Date(iso));

/** Which area an online payment belongs to, from the service that was bought. */
export function areaOfService(s: Pick<Service, 'category' | 'bookable'> | null | undefined): RevenueArea {
  if (!s) return 'other';
  if (s.category === 'academy') return 'academy';
  if (s.category === 'testing') return 'other';
  return s.bookable ? 'clinic' : 'other';
}

export async function revenueLines(opts: { from: string; to: string; includeClubs: boolean }): Promise<RevenueLine[]> {
  const repo = db();
  const { from, to } = opts;
  const startIso = new Date(`${addDays(from, -1)}T00:00:00Z`).toISOString(); // a day either side; trimmed by Melbourne date below
  const endIso = new Date(`${addDays(to, 2)}T00:00:00Z`).toISOString();
  const [appointments, payments, invoices, income, services, transfers] = await Promise.all([
    safe(repo.list('appointments', { range: { column: 'paid_at', gte: startIso, lt: endIso }, limit: 10000 })),
    safe(repo.list('payments', { range: { column: 'paid_at', gte: startIso, lt: endIso }, limit: 10000 })),
    opts.includeClubs ? safe(repo.list('client_invoices', { range: { column: 'paid_on', gte: from, lt: addDays(to, 1) }, limit: 5000 })) : Promise.resolve([]),
    safe(repo.list('other_income', { range: { column: 'received_on', gte: from, lt: addDays(to, 1) }, limit: 10000 })),
    safe(repo.list('services', { limit: 500 })),
    safe(repo.list('bank_transfers', { eq: { status: 'received' }, limit: 5000 })),
  ]);
  const bySlug = new Map(services.map((s) => [s.slug, s]));
  const transferByRef = new Map(transfers.map((t) => [t.reference, t]));
  const invoiceRefs = new Set((await safe(repo.list('client_invoices', { limit: 5000 }))).map((i) => i.stripe_invoice_id).filter(Boolean) as string[]);
  const lines: RevenueLine[] = [];

  for (const a of appointments) {
    if (!a.paid_at || !a.paid_method || a.paid_method === 'online' || !a.paid_cents) continue; // online: counted from the online payment
    lines.push({ date: dateOf(a.paid_at), area: 'clinic', method: a.paid_method, amount_cents: a.paid_cents, description: a.service_name, source: 'booking', ref: a.id });
  }
  for (const p of payments) {
    const amount = netCents(p);
    if (!p.paid_at || amount <= 0) continue;
    if (invoiceRefs.has(p.provider_ref)) continue; // a club invoice paid through Stripe – counted from the invoice
    const transfer = p.provider === 'bank_transfer' ? transferByRef.get(p.provider_ref) : undefined;
    const area: RevenueArea = transfer?.academy_enrolment_id ? 'academy' : p.service_slug ? areaOfService(bySlug.get(p.service_slug)) : /academy/i.test(p.description ?? '') ? 'academy' : 'other';
    lines.push({ date: dateOf(p.paid_at), area, method: p.provider === 'bank_transfer' ? 'bank_transfer' : 'online', amount_cents: amount, description: p.description ?? 'Online payment', source: 'online', ref: p.provider_ref });
  }
  for (const i of invoices) {
    if (!i.paid_on || i.amount_paid_cents <= 0 || i.status === 'void') continue;
    // Clubs pay by bank transfer unless the invoice says otherwise.
    const method: PayMethod = i.method === 'stripe' ? 'online' : i.method === 'cash' ? 'cash' : 'bank_transfer';
    lines.push({ date: i.paid_on, area: 'clubs', method, amount_cents: i.amount_paid_cents, description: `Invoice ${i.number}`, source: 'invoice', ref: i.id });
  }
  for (const o of income) {
    lines.push({ date: o.received_on, area: o.area, method: o.method, amount_cents: o.amount_cents, description: o.description, source: 'income', ref: o.id });
  }
  return lines.filter((l) => l.date >= from && l.date <= to).sort((a, b) => b.date.localeCompare(a.date));
}

/* ------------------------------------------------------------------ the report */

export async function revenueReport(raw: unknown, opts: { includeClubs: boolean }) {
  const q = ReportQuery.parse(raw);
  const range = defaultRange(q.period);
  const from = q.from ?? range.from;
  const to = q.to ?? range.to;
  if (from > to) throw new HttpError(422, 'The start date is after the end date');

  const all = await revenueLines({ from, to, includeClubs: opts.includeClubs });
  const lines = all.filter((l) => (q.area === 'all' || l.area === q.area) && (q.method === 'all' || l.method === q.method));

  const buckets = new Map(bucketKeys(q.period, from, to).map((k) => [k, { key: k, label: bucketLabel(q.period, k), total: 0, count: 0, by_method: zero(PAY_METHODS), by_area: zero(REVENUE_AREAS) }]));
  const totals = { total: 0, count: 0, by_method: zero(PAY_METHODS), by_area: zero(REVENUE_AREAS) };
  for (const l of lines) {
    const k = bucketKey(q.period, l.date);
    const b = buckets.get(k) ?? { key: k, label: bucketLabel(q.period, k), total: 0, count: 0, by_method: zero(PAY_METHODS), by_area: zero(REVENUE_AREAS) };
    buckets.set(k, b);
    for (const t of [b, totals]) {
      t.total += l.amount_cents;
      t.count += 1;
      t.by_method[l.method] += l.amount_cents;
      t.by_area[l.area] += l.amount_cents;
    }
  }
  return {
    period: q.period,
    from,
    to,
    area: q.area,
    method: q.method,
    totals,
    buckets: [...buckets.values()].sort((a, b) => a.key.localeCompare(b.key)),
    lines: lines.slice(0, 1000),
    lines_total: lines.length,
    clubs_included: opts.includeClubs,
    labels: { methods: PAY_METHOD_LABELS, areas: REVENUE_AREA_LABELS },
  };
}

/** The report's transactions as a CSV file (for the accountant or a spreadsheet). */
export function reportCsv(r: Awaited<ReturnType<typeof revenueReport>>): string {
  const cell = (v: string | number) => {
    const s = String(v);
    // Quote, and stop spreadsheet formulas from running.
    return `"${(/^[=+\-@]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`;
  };
  const rows = [['Date', 'Area', 'Paid by', 'Amount', 'Description', 'Source'].map(cell).join(',')];
  for (const l of r.lines) rows.push([l.date, REVENUE_AREA_LABELS[l.area], PAY_METHOD_LABELS[l.method], (l.amount_cents / 100).toFixed(2), l.description, l.source].map(cell).join(','));
  return rows.join('\r\n');
}

/* ------------------------------------------------------------------ one-off income */

export const IncomeInput = z.object({
  received_on: ymd,
  area: z.enum(REVENUE_AREAS),
  method: z.enum(PAY_METHODS),
  amount_cents: z.number().int().min(1, 'Enter an amount').max(10_000_000),
  description: z.string().trim().min(2, 'Say what it was for').max(300),
});

export async function addIncome(raw: unknown, actor: string) {
  const v = IncomeInput.parse(raw);
  if (v.received_on > addDays(melbourneDate(), 1)) throw new HttpError(422, 'Income can’t be dated in the future', { received_on: 'Choose today or an earlier date' });
  return db().insert('other_income', { ...v, created_by: actor.slice(0, 200) });
}
