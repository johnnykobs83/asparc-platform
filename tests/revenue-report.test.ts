import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { PATCH as apptPATCH } from '../app/api/admin/appointments/[id]/route';
import { POST as apptPOST } from '../app/api/admin/appointments/route';
import { DELETE as incomeDELETE } from '../app/api/admin/revenue/income/[id]/route';
import { POST as incomePOST } from '../app/api/admin/revenue/income/route';
import { GET as reportGET } from '../app/api/admin/revenue/report/route';
import { db } from '../lib/db';
import type { Appointment, Practitioner, Service } from '../lib/db/types';
import { bucketKey, bucketLabel, defaultRange } from '../lib/finance/revenue-report';
import { listServices } from '../lib/kb/service';
import { addDays, melbourneDate } from '../lib/time/melbourne';
import { adminCookie, ctx, freshDb, req } from './helpers';

const ALL_WEEK = Object.fromEntries(['0', '1', '2', '3', '4', '5', '6'].map((d) => [d, [{ start: 360, end: 1200 }]]));
const DAY = addDays(melbourneDate(), 2);
const TODAY = melbourneDate();

async function setup(): Promise<{ p: Practitioner; s60: Service }> {
  const all = await listServices();
  const s60 = (await db().update('services', all.find((x) => x.slug === 'remedial-massage-60')!.id, { availability: 'available', price_status: 'approved', price_cents: 14500 }))!;
  const p = await db().insert('practitioners', { name: 'John', service_ids: [s60.id], weekly_hours: ALL_WEEK });
  return { p, s60 };
}
const book = async (body: Record<string, unknown>) => apptPOST(req('/api/admin/appointments', { body, cookie: await adminCookie('staff') }));
const patch = async (id: string, body: Record<string, unknown>, role: 'owner' | 'manager' | 'staff' = 'staff') => apptPATCH(req(`/api/admin/appointments/${id}`, { method: 'PATCH', body, cookie: await adminCookie(role) }), ctx(id));
type Report = { from: string; to: string; totals: { total: number; count: number; by_method: Record<string, number>; by_area: Record<string, number> }; buckets: { key: string; total: number }[]; lines: { area: string; method: string; amount_cents: number; source: string; ref: string }[]; clubs_included: boolean };
const report = async (q: Record<string, string>, role: 'owner' | 'manager' = 'owner') =>
  (await (await reportGET(req(`/api/admin/revenue/report?${new URLSearchParams(q)}`, { cookie: await adminCookie(role) }))).json()) as Report;

describe('Discounts on bookings', () => {
  beforeEach(() => freshDb());

  it('lets staff discount a new booking to any amount, but only with a reason', async () => {
    const { p, s60 } = await setup();
    const base = { practitioner_id: p.id, service_id: s60.id, date: DAY, minutes: 600, full_name: 'Disc Client', phone: '0400 111 999' };
    const noReason = await book({ ...base, price_cents: 11237 });
    assert.equal(noReason.status, 422);
    assert.equal(((await noReason.json()) as { fields: Record<string, string> }).fields.price_note, 'Enter a reason for the discount');

    const r = await book({ ...base, price_cents: 11237, price_note: 'Club member', repeat: { every_weeks: 1, count: 3 } });
    assert.equal(r.status, 201);
    const made = (await db().list('appointments')).filter((a) => a.customer_id);
    assert.equal(made.length, 3);
    assert.ok(made.every((a) => a.final_price_cents === 11237 && a.price_note === 'Club member' && a.price_cents === 14500), 'every session in the repeat is discounted, with the reason');

    // The list price needs no reason.
    assert.equal((await book({ ...base, minutes: 840, price_cents: 14500 })).status, 201);
  });

  it('needs a reason when a booking’s price is changed later; the list price resets it', async () => {
    const { p, s60 } = await setup();
    await book({ practitioner_id: p.id, service_id: s60.id, date: DAY, minutes: 600, full_name: 'Later Client', phone: '0400 111 888' });
    const a = (await db().list('appointments'))[0];
    assert.equal((await patch(a.id, { price: { final_price_cents: 9000, note: null } })).status, 422);
    assert.equal((await patch(a.id, { price: { final_price_cents: 9000, note: '10-pack' } })).status, 200);
    assert.equal((await db().get('appointments', a.id))!.final_price_cents, 9000);
    assert.equal((await patch(a.id, { price: { final_price_cents: 14500, note: null } })).status, 200);
    const reset = (await db().get('appointments', a.id))!;
    assert.equal(reset.final_price_cents, null);
    assert.equal(reset.price_note, null);
  });
});

describe('Booking payments and revenue reports', () => {
  beforeEach(() => freshDb());

  async function paidBooking(minutes: number, payment: { method: string; amount_cents: number }, priceCents?: number): Promise<Appointment> {
    const { p, s60 } = (await db().list('practitioners')).length ? { p: (await db().list('practitioners'))[0], s60: (await listServices()).find((x) => x.slug === 'remedial-massage-60')! } : await setup();
    const r = await book({ practitioner_id: p.id, service_id: s60.id, date: DAY, minutes, full_name: `Client ${minutes}`, phone: '0400 000 111', ...(priceCents ? { price_cents: priceCents, price_note: 'Discount' } : {}) });
    assert.equal(r.status, 201);
    const a = ((await r.json()) as { appointment: Appointment }).appointment;
    assert.equal((await patch(a.id, { payment })).status, 200);
    return (await db().get('appointments', a.id))!;
  }

  it('records how each booking was paid and totals it by method; online isn’t counted twice', async () => {
    const cash = await paidBooking(600, { method: 'cash', amount_cents: 14500 });
    assert.equal(cash.paid_method, 'cash');
    assert.ok(cash.paid_at && cash.paid_by === 'staff@asparc.test');
    await paidBooking(720, { method: 'card', amount_cents: 11000 }, 11000); // discounted – the report counts what was paid
    await paidBooking(840, { method: 'online', amount_cents: 14500 });
    // The matching online payment is what counts it.
    await db().insert('payments', { provider_ref: 'pi_online_1', description: 'Remedial Massage – 60 min', amount_cents: 14500, status: 'succeeded', paid_at: new Date().toISOString(), service_slug: 'remedial-massage-60' });

    const r = await report({ period: 'day' });
    assert.equal(r.totals.by_method.cash, 14500);
    assert.equal(r.totals.by_method.card, 11000);
    assert.equal(r.totals.by_method.online, 14500);
    assert.equal(r.totals.total, 40000, 'online booking + its online payment count once');
    assert.equal(r.totals.by_area.clinic, 40000);
    assert.equal(r.buckets.find((b) => b.key === TODAY)!.total, 40000);

    const cardOnly = await report({ period: 'day', method: 'card' });
    assert.equal(cardOnly.totals.total, 11000);

    // Undo a payment.
    assert.equal((await patch(cash.id, { payment: null })).status, 200);
    assert.equal((await report({ period: 'day' })).totals.by_method.cash, 0);
  });

  it('won’t mark a cancelled booking paid', async () => {
    const { p, s60 } = await setup();
    const a = ((await (await book({ practitioner_id: p.id, service_id: s60.id, date: DAY, minutes: 600, full_name: 'Gone Client', phone: '0400 555 000' })).json()) as { appointment: Appointment }).appointment;
    await patch(a.id, { status: 'cancelled' });
    assert.equal((await patch(a.id, { payment: { method: 'cash', amount_cents: 14500 } })).status, 409);
  });

  it('splits revenue by area – clinic, Academy, clubs (owner only) and other work – from every source', async () => {
    await setup();
    const owner = await adminCookie('owner');
    // Academy term paid online, and an Academy transfer ticked off.
    await db().insert('payments', { provider_ref: 'pi_acad', description: 'Academy term', amount_cents: 29900, status: 'succeeded', paid_at: new Date().toISOString(), service_slug: 'performance-academy' });
    // A club invoice paid by bank transfer, and its Stripe copy that must not count twice.
    const club = await db().insert('clients', { name: 'Avondale FC', kind: 'club', status: 'active' } as Partial<import('../lib/db/types').Client> as import('../lib/db/types').Client);
    if (club) {
      await db().insert('client_invoices', { client_id: club.id, number: 'INV-0001', issued_on: TODAY, due_on: TODAY, amount_cents: 110000, gst_cents: 10000, amount_paid_cents: 110000, paid_on: TODAY, method: 'bank_transfer', status: 'paid', stripe_invoice_id: 'in_club_1' } as Partial<import('../lib/db/types').ClientInvoice> as import('../lib/db/types').ClientInvoice);
      await db().insert('payments', { provider_ref: 'in_club_1', description: 'Invoice INV-0001', amount_cents: 110000, status: 'succeeded', paid_at: new Date().toISOString() });
    }
    // Other work entered by hand.
    const add = await incomePOST(req('/api/admin/revenue/income', { body: { received_on: TODAY, area: 'other', method: 'bank_transfer', amount_cents: 50000, description: 'Corporate screening day' }, cookie: owner }));
    assert.equal(add.status, 201);
    assert.equal((await incomePOST(req('/api/admin/revenue/income', { body: { received_on: addDays(TODAY, 5), area: 'other', method: 'cash', amount_cents: 100, description: 'Future' }, cookie: owner }))).status, 422);

    const r = await report({ period: 'month' });
    assert.equal(r.totals.by_area.academy, 29900);
    assert.equal(r.totals.by_area.other, 50000);
    if (club) {
      assert.equal(r.totals.by_area.clubs, 110000, 'the club invoice counts once');
      assert.equal(r.lines.filter((l) => l.area === 'clubs').length, 1);
      const manager = await report({ period: 'month' }, 'manager');
      assert.equal(manager.clubs_included, false);
      assert.equal(manager.totals.by_area.clubs, 0, 'club figures are owner-only');
      assert.equal(manager.totals.total, 29900 + 50000);
    }
    assert.equal((await report({ period: 'month', area: 'academy' })).totals.total, 29900);

    // Deleting a hand-entered line removes it.
    const income = (await db().list('other_income'))[0];
    assert.equal((await incomeDELETE(req(`/api/admin/revenue/income/${income.id}`, { method: 'DELETE', cookie: owner }), ctx(income.id))).status, 200);
    assert.equal((await report({ period: 'month' })).totals.by_area.other, 0);

    // CSV download.
    const csv = await reportGET(req('/api/admin/revenue/report?period=month&format=csv', { cookie: owner }));
    assert.match(csv.headers.get('content-type') ?? '', /text\/csv/);
    assert.match(await csv.text(), /^"Date","Area","Paid by","Amount"/);
  });

  it('groups by day, week, month, calendar year and financial year', () => {
    assert.equal(bucketKey('week', '2026-12-24'), '2026-12-21', 'weeks start on Monday');
    assert.equal(bucketKey('month', '2026-12-24'), '2026-12');
    assert.equal(bucketKey('year', '2026-12-24'), '2026');
    assert.equal(bucketKey('fy', '2026-12-24'), 'FY2027');
    assert.equal(bucketKey('fy', '2026-06-30'), 'FY2026');
    assert.equal(bucketLabel('fy', 'FY2027'), 'FY 2026–27');
    assert.equal(bucketLabel('month', '2026-12'), 'Dec 2026');
    assert.equal(bucketLabel('week', '2026-12-21'), 'Week of Mon 21 Dec');
    assert.deepEqual(defaultRange('month', '2026-12-22'), { from: '2026-01-01', to: '2026-12-22' });
    assert.deepEqual(defaultRange('fy', '2026-12-22'), { from: '2024-07-01', to: '2026-12-22' }, 'three financial years: FY25, FY26 and this one');
  });
});
