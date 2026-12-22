import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { POST as dupPOST } from '../app/api/admin/training/sessions/[id]/duplicate/route';
import { PATCH as sPATCH } from '../app/api/admin/training/sessions/[id]/route';
import { GET as sGET, POST as sPOST } from '../app/api/admin/training/sessions/route';
import { listExercises } from '../lib/training/library';
import type { Block } from '../lib/training/prescription';
import { sessionSummary } from '../lib/training/sessions';
import { adminCookie, ctx, freshDb, req } from './helpers';

type S = { id: string; name: string; blocks: Block[] };
async function ids() {
  const all = await listExercises();
  const by = (slug: string) => all.find((e) => e.slug === slug)!.id;
  return { mob: by('dynamic-mobility'), acc: by('acceleration-runs'), maxv: by('max-velocity-runs'), sprint: by('sprint-intervals'), bike: by('assault-bike-intervals') };
}

describe('BODYBUILD IQ – Training Block Builder', () => {
  beforeEach(() => freshDb());

  it('saves a session of named blocks with typed prescriptions, reusable as a template', async () => {
    const x = await ids();
    const blocks = [
      { id: 'warmup01', name: 'Warm-up', duration_min: 10, instructions: 'Dynamic mobility, drills, activation', items: [{ id: 'item0001', exercise_id: x.mob, prescription: { sets: '1', duration_s: '300' } }] },
      { id: 'accel001', name: 'Acceleration', duration_min: 10, items: [{ id: 'item0002', exercise_id: x.acc, prescription: { reps: '4', distance_m: '10', recovery_method: 'Full rest' } }, { id: 'item0003', exercise_id: x.acc, prescription: { reps: '4', distance_m: '20', recovery_method: 'Full rest' } }] },
      { id: 'maxvel01', name: 'Maximum velocity', items: [{ id: 'item0004', exercise_id: x.maxv, prescription: { reps: '4', distance_m: '30', target_speed_kmh: '30', recovery_s: '120' } }] },
      // weight_kg isn't a running field – dropped.
      { id: 'condit01', name: 'Conditioning', items: [{ id: 'item0005', exercise_id: x.sprint, prescription: { reps: '6', distance_m: '100', pct_max_speed: '90', recovery_s: '90', weight_kg: '20' } }] },
    ];
    const r = await sPOST(req('/api/admin/training/sessions', { body: { name: 'Football speed and conditioning', blocks }, cookie: await adminCookie('staff') }));
    assert.equal(r.status, 201);
    const { session } = (await r.json()) as { session: S };
    assert.deepEqual(session.blocks.map((b) => b.name), ['Warm-up', 'Acceleration', 'Maximum velocity', 'Conditioning']);
    assert.equal(session.blocks[3].items[0].prescription.weight_kg, undefined);
    assert.equal(session.blocks[0].duration_min, 10);

    const lines = await sessionSummary(session.blocks);
    assert.ok(lines.includes('  • Sprint intervals – 6 × 100 m @ 90% max speed · 90 s recovery'), lines.join('\n'));

    const list = (await (await sGET(req('/api/admin/training/sessions', { cookie: await adminCookie('staff') }))).json()) as { sessions: S[] };
    assert.equal(list.sessions.length, 1);
  });

  it('refuses exercises that are not in the library, duplicates and archives', async () => {
    const x = await ids();
    const bad = await sPOST(req('/api/admin/training/sessions', { body: { name: 'Bad', blocks: [{ id: 'block001', name: 'A', items: [{ id: 'item0001', exercise_id: '00000000-0000-4000-8000-000000000000' }] }] }, cookie: await adminCookie('staff') }));
    assert.equal(bad.status, 422);

    const { session } = (await (await sPOST(req('/api/admin/training/sessions', { body: { name: 'Bike', blocks: [{ id: 'block001', name: 'Conditioning', items: [{ id: 'item0001', exercise_id: x.bike, prescription: { rounds: '8', work_s: '20', recovery_s: '40', rpe: '9' } }] }] }, cookie: await adminCookie('staff') }))).json()) as { session: S };
    const copy = (await (await dupPOST(req(`/api/admin/training/sessions/${session.id}/duplicate`, { body: {}, cookie: await adminCookie('staff') }), ctx(session.id))).json()) as { session: S };
    assert.equal(copy.session.name, 'Bike (copy)');
    assert.notEqual(copy.session.blocks[0].id, session.blocks[0].id, 'new ids');
    assert.deepEqual(copy.session.blocks[0].items[0].prescription, session.blocks[0].items[0].prescription);

    assert.equal((await sPATCH(req(`/api/admin/training/sessions/${session.id}`, { method: 'PATCH', body: { archived: true }, cookie: await adminCookie('staff') }), ctx(session.id))).status, 200);
    const list = (await (await sGET(req('/api/admin/training/sessions', { cookie: await adminCookie('staff') }))).json()) as { sessions: S[] };
    assert.deepEqual(list.sessions.map((s) => s.name), ['Bike (copy)']);
  });
});
