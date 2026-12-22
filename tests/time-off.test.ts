import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { PATCH as apptPATCH } from '../app/api/admin/appointments/[id]/route';
import { POST as apptPOST } from '../app/api/admin/appointments/route';
import { DELETE as offDELETE } from '../app/api/admin/time-off/[id]/route';
import { GET as offGET, POST as offPOST } from '../app/api/admin/time-off/route';
import { POST as bookPOST } from '../app/api/bookings/route';
import { getAvailability, melbourneLocalToUtc } from '../lib/bookings/service';
import { describeTimeOff } from '../lib/bookings/time-off';
import { db } from '../lib/db';
import type { Practitioner, Service } from '../lib/db/types';
import { listServices } from '../lib/kb/service';
import { addDays, melbourneDate } from '../lib/time/melbourne';
import { adminCookie, ctx, freshDb, req } from './helpers';

const ALL_WEEK = Object.fromEntries(['0', '1', '2', '3', '4', '5', '6'].map((d) => [d, [{ start: 360, end: 1200 }]]));
const DAY = addDays(melbourneDate(), 3);
const at = (minutes: number, day = DAY) => melbourneLocalToUtc(day, minutes).toISOString();

async function setup(): Promise<{ p: Practitioner; q: Practitioner; s60: Service }> {
  const all = await listServices();
  const s60 = (await db().update('services', all.find((x) => x.slug === 'remedial-massage-60')!.id, { availability: 'available' }))!;
  const p = await db().insert('practitioners', { name: 'John', service_ids: [s60.id], weekly_hours: ALL_WEEK });
  const q = await db().insert('practitioners', { name: 'Miguel', service_ids: [s60.id], weekly_hours: ALL_WEEK });
  return { p, q, s60 };
}
const block = async (body: Record<string, unknown>, role: 'owner' | 'staff' = 'staff') => offPOST(req('/api/admin/time-off', { body, cookie: await adminCookie(role) }));
const slots = async (serviceId: string, practitionerId: string | null = null, day = DAY) => (await getAvailability(serviceId, day, 1, practitionerId)).days[0].slots;

describe('Time off – leave, sick days and closures', () => {
  beforeEach(() => freshDb());

  it('blocks whole days for one practitioner only; online booking skips them', async () => {
    const { p, q, s60 } = await setup();
    assert.ok((await slots(s60.id, p.id)).length > 0);
    const r = await block({ practitioner_id: p.id, kind: 'days', start_date: DAY, end_date: addDays(DAY, 6), reason: 'leave', note: 'Holiday' });
    assert.equal(r.status, 201);
    assert.equal((await slots(s60.id, p.id)).length, 0);
    assert.equal((await slots(s60.id, p.id, addDays(DAY, 6))).length, 0, 'the last day is off too');
    assert.ok((await slots(s60.id, p.id, addDays(DAY, 7))).length > 0, 'back the day after');
    assert.ok((await slots(s60.id, q.id)).length > 0, 'Miguel is still bookable');
    // "Any practitioner" still offers Miguel's times.
    assert.ok((await slots(s60.id)).every((s) => s.practitioner_id === q.id));
  });

  it('blocks part of a day and refuses a booking sent for that time', async () => {
    const { p, s60 } = await setup();
    await block({ practitioner_id: p.id, kind: 'hours', start_date: DAY, start_time: '12:00', end_time: '15:00', reason: 'sick' });
    const starts = (await slots(s60.id, p.id)).map((s) => s.start);
    assert.ok(!starts.includes(at(720)) && !starts.includes(at(840)));
    assert.ok(!starts.includes(at(690)), 'a 60-minute session starting 11:30 would run into it');
    assert.ok(starts.includes(at(660)) && starts.includes(at(900)));
    const r = await bookPOST(req('/api/bookings', { body: { service_id: s60.id, practitioner_id: p.id, start: at(780), full_name: 'Online Person', email: 'o@example.com', phone: '0400 111 222', consent_contact: true } }));
    assert.equal(r.status, 409);
  });

  it('closes the clinic for everyone, and lists bookings that clash', async () => {
    const { p, q, s60 } = await setup();
    const cookie = await adminCookie('staff');
    const made = await apptPOST(req('/api/admin/appointments', { body: { practitioner_id: q.id, service_id: s60.id, date: DAY, minutes: 600, full_name: 'Phone Client', phone: '0400 555 666' }, cookie }));
    assert.equal(made.status, 201);
    const r = await (await block({ practitioner_id: 'all', kind: 'days', start_date: DAY, reason: 'public_holiday' })).json();
    assert.equal(r.clashes.length, 1, 'the existing booking is flagged, not cancelled');
    assert.equal((await db().list('appointments'))[0].status, 'confirmed');
    assert.equal((await slots(s60.id, p.id)).length, 0);
    assert.equal((await slots(s60.id, q.id)).length, 0);
    const list = await (await offGET(req('/api/admin/time-off', { cookie }))).json();
    assert.equal(list.time_off[0].clashes.length, 1);
    assert.equal(list.time_off[0].reason_label, 'Public holiday / clinic closed');
  });

  it("stops staff booking or moving a booking into someone's time off; removing it reopens the times", async () => {
    const { p, s60 } = await setup();
    const cookie = await adminCookie('staff');
    const off = await (await block({ practitioner_id: p.id, kind: 'days', start_date: DAY, reason: 'sick' })).json();
    const r = await apptPOST(req('/api/admin/appointments', { body: { practitioner_id: p.id, service_id: s60.id, date: DAY, minutes: 600, full_name: 'Phone Client', phone: '0400 555 666' }, cookie }));
    assert.equal(r.status, 409);
    assert.match((await r.json()).error, /John is marked as away then \(Sick\)/);

    // A booking the next day can't be dragged into the sick day.
    const next = addDays(DAY, 1);
    const ok = await (await apptPOST(req('/api/admin/appointments', { body: { practitioner_id: p.id, service_id: s60.id, date: next, minutes: 600, full_name: 'Phone Client', phone: '0400 555 666' }, cookie }))).json();
    const mv = await apptPATCH(req(`/x`, { method: 'PATCH', body: { move: { date: DAY, minutes: 600 } }, cookie }), ctx(ok.appointment.id));
    assert.equal(mv.status, 409);

    // A weekly repeat skips the away day and books the rest.
    const rep = await (await apptPOST(req('/api/admin/appointments', { body: { practitioner_id: p.id, service_id: s60.id, date: DAY, minutes: 480, full_name: 'Weekly Client', phone: '0400 777 888', repeat: { every_weeks: 1, count: 2 } }, cookie }))).json();
    assert.equal(rep.skipped.length, 1);
    assert.match(rep.skipped[0].reason, /^Away/);

    assert.equal((await offDELETE(req('/x', { method: 'DELETE', cookie }), ctx(off.time_off.id))).status, 200);
    assert.ok((await slots(s60.id, p.id)).length > 0, 'bookable again');
  });

  it('checks the input and describes blocks in plain words', async () => {
    const { p } = await setup();
    const bad = await block({ practitioner_id: p.id, kind: 'hours', start_date: DAY, start_time: '15:00', end_time: '12:00' });
    assert.equal(bad.status, 422);
    assert.equal((await block({ practitioner_id: p.id, kind: 'days', start_date: DAY, end_date: addDays(DAY, -1) })).status, 422);
    const t = { starts_at: melbourneLocalToUtc('2027-01-05', 0).toISOString(), ends_at: melbourneLocalToUtc('2027-01-10', 0).toISOString(), all_day: true };
    assert.equal(describeTimeOff(t), 'Tue 5 Jan – Sat 9 Jan');
    assert.equal(describeTimeOff({ starts_at: melbourneLocalToUtc('2027-01-05', 780).toISOString(), ends_at: melbourneLocalToUtc('2027-01-05', 900).toISOString(), all_day: false }), 'Tue 5 Jan, 1:00 pm – 3:00 pm');
  });
});
