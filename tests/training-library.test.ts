import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { POST as mediaPOST } from '../app/api/admin/training/exercises/[id]/media/route';
import { PATCH as exPATCH } from '../app/api/admin/training/exercises/[id]/route';
import { GET as exGET, POST as exPOST } from '../app/api/admin/training/exercises/route';
import { exerciseFigureSvg, FIGURES } from '../lib/training/figures';
import { describePrescription } from '../lib/training/prescription';
import { STARTER_EXERCISES } from '../lib/training/seed';
import { adminCookie, ctx, freshDb, req } from './helpers';

type Ex = { id: string; slug: string; name: string; category: string; is_custom: boolean; archived: boolean; defaults: Record<string, string>; media_urls: { path: string; url: string | null }[] };
const list = async (q = '', role: 'owner' | 'manager' | 'staff' = 'staff') => (await (await exGET(req(`/api/admin/training/exercises${q}`, { cookie: await adminCookie(role) }))).json()) as { exercises: Ex[] };
const patch = async (id: string, body: unknown, role: 'owner' | 'manager' | 'staff' = 'staff') => exPATCH(req(`/api/admin/training/exercises/${id}`, { method: 'PATCH', body, cookie: await adminCookie(role) }), ctx(id));

describe('BODYBUILD IQ – exercise library', () => {
  beforeEach(() => freshDb());

  it('starts with the ASPARC starter library, once', async () => {
    const a = await list();
    assert.equal(a.exercises.length, STARTER_EXERCISES.length);
    assert.ok(a.exercises.some((e) => e.slug === 'incline-dumbbell-press'));
    assert.equal((await list()).exercises.length, STARTER_EXERCISES.length, 'no duplicates on the next visit');
  });

  it('lets a coach add their own exercise, keeping only the prescription fields its type uses', async () => {
    const r = await exPOST(
      req('/api/admin/training/exercises', {
        body: { name: 'Landmine press', category: 'resistance', primary_muscle: 'Chest', equipment: ['Barbell', 'Landmine'], instructions: ['Hold the end of the bar at the shoulder.', 'Press up and forward.'], cues: ['Ribs down'], defaults: { sets: '3', reps: '8–10', distance_m: '100' } },
        cookie: await adminCookie('staff'),
      }),
    );
    assert.equal(r.status, 201);
    const { exercise } = (await r.json()) as { exercise: Ex };
    assert.equal(exercise.slug, 'landmine-press');
    assert.equal(exercise.is_custom, true);
    assert.deepEqual(exercise.defaults, { sets: '3', reps: '8–10' }, 'distance is not a resistance field');
    const again = (await (await exPOST(req('/api/admin/training/exercises', { body: { name: 'Landmine press', category: 'resistance' }, cookie: await adminCookie('staff') }))).json()) as { exercise: Ex };
    assert.equal(again.exercise.slug, 'landmine-press-2');
    assert.equal((await exPOST(req('/api/admin/training/exercises', { body: { name: 'x', category: 'resistance' }, cookie: await adminCookie('staff') }))).status, 422);
  });

  it('archives library exercises (owners/managers) without deleting them', async () => {
    const e = (await list()).exercises.find((x) => x.slug === 'pec-deck')!;
    assert.equal((await patch(e.id, { archived: true }, 'staff')).status, 403);
    assert.equal((await patch(e.id, { archived: true }, 'manager')).status, 200);
    assert.ok(!(await list()).exercises.some((x) => x.id === e.id), 'hidden from the library');
    assert.ok((await list('?archived=1')).exercises.some((x) => x.id === e.id && x.archived), 'still there when asked');
    // A coach can edit the details of any exercise.
    assert.equal((await patch(e.id, { cues: ['Squeeze at the front'] }, 'staff')).status, 200);
  });

  it('takes photos and videos uploaded for that exercise only', async () => {
    const e = (await list()).exercises.find((x) => x.slug === 'leg-press')!;
    const other = (await list()).exercises.find((x) => x.slug === 'plank')!;
    const up = (await (await mediaPOST(req(`/api/admin/training/exercises/${e.id}/media`, { body: { content_type: 'image/png' }, cookie: await adminCookie('staff') }), ctx(e.id))).json()) as { path: string; kind: string; upload: { url: string } };
    assert.match(up.path, new RegExp(`^training/exercises/${e.id}/.+\\.png$`));
    assert.equal(up.kind, 'image');
    assert.equal((await mediaPOST(req(`/api/admin/training/exercises/${e.id}/media`, { body: { content_type: 'application/pdf' }, cookie: await adminCookie('staff') }), ctx(e.id))).status, 422);
    const wrong = up.path.replace(e.id, other.id);
    assert.equal((await patch(e.id, { media: [{ kind: 'image', path: wrong, stage: 'start' }] })).status, 422);
    const ok = (await (await patch(e.id, { media: [{ kind: 'image', path: up.path, stage: 'start' }] })).json()) as { exercise: Ex };
    assert.equal(ok.exercise.media_urls.length, 1);
    assert.ok(ok.exercise.media_urls[0].url);
  });

  it('describes prescriptions the way coaches write them', () => {
    assert.equal(describePrescription('resistance', { sets: '3', reps: '6–10', rir: '3', rest_s: '90' }), '3 × 6–10 · RIR 3 · rest 90 s');
    assert.equal(
      describePrescription('running', { reps: '6', distance_m: '100', pct_max_speed: '90', recovery_s: '90', recovery_method: 'Walk', sets: '2', set_rest_s: '180' }),
      '6 × 100 m @ 90% max speed · 90 s walk recovery · 2 sets, 3 min between',
    );
    assert.equal(describePrescription('conditioning', { rounds: '8', work_s: '20', recovery_s: '40', rpe: '9' }), '8 rounds × 20 s work / 40 s recovery · RPE 9');
    assert.equal(describePrescription('resistance', { sets: '3', duration_s: '30–60' }), '3 × 30–60 s');
    assert.equal(describePrescription('plyometric', { sets: '3', reps: '5', height_cm: '50' }), '3 × 5 · 50 cm');
  });

  it('has an original illustration for every starter exercise', () => {
    for (const e of STARTER_EXERCISES) {
      assert.ok(FIGURES[e.slug], `drawing for ${e.slug}`);
      const { svg, generic } = exerciseFigureSvg(e.slug, e.category);
      assert.ok(svg.startsWith('<svg') && svg.includes('viewBox'), e.slug);
      assert.equal(generic, false);
    }
    assert.equal(exerciseFigureSvg(null, 'running').generic, true, 'custom exercises fall back to their category');
  });
});
