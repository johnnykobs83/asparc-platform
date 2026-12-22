import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { POST as membersPOST } from '../app/api/admin/members/route';
import { POST as assignPOST } from '../app/api/admin/training/assign/route';
import { GET as detailGET } from '../app/api/admin/training/assignments/[id]/route';
import { GET as progGET } from '../app/api/admin/training/programs/route';
import { POST as actPOST } from '../app/api/members/training/activities/route';
import { POST as measPOST } from '../app/api/members/training/measurements/route';
import { GET as mineGET } from '../app/api/members/training/route';
import { DELETE as wDELETE } from '../app/api/members/training/workouts/[id]/route';
import { POST as wPOST } from '../app/api/members/training/workouts/route';
import { POST as setPwPOST } from '../app/api/members/set-password/route';
import { db } from '../lib/db';
import type { Customer } from '../lib/db/types';
import type { ClientTraining } from '../lib/training/member';
import { describeActual, type LogEntry } from '../lib/training/logs';
import { addDays, melbourneDate } from '../lib/time/melbourne';
import { adminCookie, ctx, freshDb, req } from './helpers';

const PW = 'Kick-off-Ready-2027';
const TODAY = melbourneDate();
const cookieOf = (res: Response) => (res.headers.get('set-cookie') ?? '').split(';')[0];

/** A client with a member login linked to their client record, Training switched on as asked. */
async function client(email: string, training = true) {
  const c = await db().insert('customers', { full_name: 'John Kobiela', email, phone: null, preferred_contact: 'email', consent_contact: true, source: 'other' } as Partial<Customer> as Customer);
  const res = await membersPOST(req('/api/admin/members', { body: { full_name: 'John Kobiela', email, access_training: training, send_email: false }, cookie: await adminCookie('owner') }));
  assert.equal(res.status, 201);
  const added = (await res.json()) as { link: string; member: { id: string } };
  const pw = await setPwPOST(req('/api/members/set-password', { body: { token: added.link.split('/members/set-password/')[1], password: PW } }));
  return { customer: c, cookie: cookieOf(pw), memberId: added.member.id };
}

async function assignProject(customerId: string, start = TODAY) {
  const programs = ((await (await progGET(req('/api/admin/training/programs', { cookie: await adminCookie('staff') }))).json()) as { programs: { id: string; name: string }[] }).programs;
  const p = programs.find((x) => x.name.startsWith('PROJECT 43'))!;
  const r = (await (await assignPOST(req('/api/admin/training/assign', { body: { program_id: p.id, target: { kind: 'client', customer_id: customerId }, start_date: start, nutrition: { calories: 2700, protein_g: 200, carbs_g: 295, fat_g: 80 } }, cookie: await adminCookie('staff') }))).json()) as { assignments: { id: string }[] };
  return r.assignments[0].id;
}

const mine = async (cookie: string) => (await (await mineGET(req('/api/members/training', { cookie }))).json()) as ClientTraining;

describe('Training IQ – the client’s program in the Members area', () => {
  beforeEach(() => freshDb());

  it('links the member login to the client record and shows only their program, with pictures and targets', async () => {
    const j = await client('kobiela.john@gmail.com');
    const m = await db().get('members', j.memberId);
    assert.equal(m!.customer_id, j.customer.id, 'linked by email');
    const empty = await mine(j.cookie);
    assert.equal(empty.programs.length, 0);

    await assignProject(j.customer.id);
    const data = await mine(j.cookie);
    assert.equal(data.programs.length, 1);
    const p = data.programs[0];
    assert.equal(p.week, 1);
    assert.equal(p.phase!.rir, '3');
    assert.equal(p.days.length, 5);
    const first = p.days[0].blocks[0].items[0];
    assert.equal(first.exercise.name, 'Incline dumbbell press');
    assert.equal(first.rx, '3 × 6–10 · RIR 1–3', 'as written – no rest or weight added');
    assert.ok(first.exercise.instructions.length > 0 && first.exercise.illustration === 'incline-dumbbell-press');
    assert.equal(data.nutrition!.protein_g, 200);

    // Someone else's client can't see it.
    const other = await client('someone@example.com');
    assert.equal((await mine(other.cookie)).programs.length, 0);
  });

  it('needs Training switched on', async () => {
    const j = await client('off@example.com', false);
    assert.equal((await mineGET(req('/api/members/training', { cookie: j.cookie }))).status, 403);
    assert.equal((await mineGET(req('/api/members/training'))).status, 401);
  });

  it('logs actual sets against the prescription taken from the program; coaches see prescribed vs actual', async () => {
    const j = await client('kobiela.john@gmail.com');
    const assignment = await assignProject(j.customer.id);
    const day = (await mine(j.cookie)).programs[0].days[0];
    const [press, bench] = day.blocks[0].items;
    const body = {
      assignment_id: assignment,
      day_key: day.key,
      performed_on: TODAY,
      entries: [
        { item_id: press.id, exercise_id: press.exercise.id, name: 'x', category: 'resistance', prescription: { sets: '99' }, rows: [{ weight_kg: 30, reps: 10, rpe: 7 }, { weight_kg: 30, reps: 9, rpe: 7 }], done: true },
        { item_id: bench.id, exercise_id: bench.exercise.id, name: 'x', category: 'resistance', rows: [{ weight_kg: 80, reps: 8 }], done: true, notes: 'Felt strong' },
      ],
      session_rpe: 7,
      duration_min: 65,
    };
    const r = await wPOST(req('/api/members/training/workouts', { body, cookie: j.cookie }));
    assert.equal(r.status, 201);
    const { log } = (await r.json()) as { log: { id: string; entries: LogEntry[]; week: number; title: string } };
    assert.equal(log.title, 'Monday – Chest + Biceps');
    assert.equal(log.week, 1);
    assert.equal(log.entries.length, 7, 'every exercise of the day is kept, done or not');
    assert.equal(log.entries[0].prescription.sets, '3', 'prescription comes from the program, not the browser');
    assert.equal(describeActual('resistance', log.entries[0].rows), '30 kg × 10, 30 kg × 9 · RPE 7');
    assert.equal(log.entries[2].done, false);

    // Saving again for the same day and date updates the same log.
    await wPOST(req('/api/members/training/workouts', { body: { ...body, session_rpe: 8 }, cookie: j.cookie }));
    assert.equal((await db().list('workout_logs')).length, 1);

    // "Last time" appears next time.
    assert.equal((await mine(j.cookie)).programs[0].days[0].blocks[0].items[1].last!.text, '80 kg × 8');

    const d = (await (await detailGET(req(`/api/admin/training/assignments/${assignment}`, { cookie: await adminCookie('staff') }), ctx(assignment))).json()) as { logs: { session_rpe: number; entries: LogEntry[] }[] };
    assert.equal(d.logs.length, 1);
    assert.equal(d.logs[0].session_rpe, 8);
    assert.equal(d.logs[0].entries[1].notes, 'Felt strong');

    assert.equal((await wPOST(req('/api/members/training/workouts', { body: { ...body, performed_on: addDays(TODAY, 3) }, cookie: j.cookie }))).status, 422, 'not in the future');
    assert.equal((await wPOST(req('/api/members/training/workouts', { body: { ...body, day_key: 'sun' }, cookie: j.cookie }))).status, 422, 'not a training day');
    const other = await client('other@example.com');
    assert.equal((await wPOST(req('/api/members/training/workouts', { body, cookie: other.cookie }))).status, 404, 'not their program');
    assert.equal((await wDELETE(req(`/api/members/training/workouts/${log.id}`, { method: 'DELETE', cookie: other.cookie }), ctx(log.id))).status, 404);
    assert.equal((await wDELETE(req(`/api/members/training/workouts/${log.id}`, { method: 'DELETE', cookie: j.cookie }), ctx(log.id))).status, 200);
  });

  it('records activity and measurements as separate entries', async () => {
    const j = await client('kobiela.john@gmail.com');
    await assignProject(j.customer.id);
    assert.equal((await actPOST(req('/api/members/training/activities', { body: { performed_on: TODAY, kind: 'steps', steps: 9200 }, cookie: j.cookie }))).status, 201);
    assert.equal((await actPOST(req('/api/members/training/activities', { body: { performed_on: TODAY, kind: 'treadmill', duration_min: 20, incline_pct: 10 }, cookie: j.cookie }))).status, 201);
    assert.equal((await actPOST(req('/api/members/training/activities', { body: { performed_on: TODAY, kind: 'rowing' }, cookie: j.cookie }))).status, 422);
    assert.equal((await measPOST(req('/api/members/training/measurements', { body: { measured_on: TODAY, weight_kg: 111.4, waist_cm: 104 }, cookie: j.cookie }))).status, 201);
    const data = await mine(j.cookie);
    assert.equal(data.activities.length, 2);
    assert.equal(data.measurements[0].weight_kg, 111.4);
    assert.equal(data.measurements[0].chest_cm, null);
  });
});
