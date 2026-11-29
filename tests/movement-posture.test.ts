import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { evaluate, maturityOffset, MovementSummary } from '../lib/movement/rubric';
import { db } from '../lib/db';
import { adminCookie, freshDb } from './helpers';
import { movementSession } from './movement-helpers';

const base = { movement: 'posture', view: 'front', duration_s: 0, quality: 0.9, scale: 1 } as const;

describe('standing posture and height', () => {
  it('Moore et al. 2015 maturity offset equations', () => {
    // boys: −8.128741 + 0.0070346 × age × sitting height
    assert.ok(Math.abs(maturityOffset('M', 13, 155, 80)! - (-8.128741 + 0.0070346 * 13 * 80)) < 1e-9);
    assert.equal(maturityOffset('M', 13, 155, null), null, 'boys need sitting height');
    // girls: −7.709133 + 0.0042232 × age × height
    assert.ok(Math.abs(maturityOffset('F', 12, 150)! - (-7.709133 + 0.0042232 * 12 * 150)) < 1e-9);
  });

  it('rates alignment from the photos and reports height, leg length and growth-spurt timing', () => {
    const s = MovementSummary.parse({
      ...base,
      posture: {
        views: { front: { headTilt: 1, shoulders: 4, pelvis: 1, trunkSide: 0.5, kneeL: 3, kneeR: 12 }, back: { shoulders: 3, pelvis: 1.5 }, left: { headFwd: 22, trunk: 2, hipFwd: 4, knee: -8 }, right: { headFwd: 18 } },
        height: { standing_cm: 160, sitting_cm: 82, mass_kg: 50, age_y: 13.5, sex: 'M' },
      },
    });
    const r = evaluate(s);
    const f = (k: string) => r.findings.find((x) => x.key === k)!;
    assert.equal(f('shoulders').status, 'fair', 'mean of front 4° and back 3°');
    assert.ok(f('shoulders').value.startsWith('left higher by 4°') && f('shoulders').value.includes('average of the front and back photos'), f('shoulders').value);
    assert.equal(f('knee_align').status, 'work');
    assert.equal(f('head_fwd').status, 'fair');
    assert.equal(f('knee_sag').status, 'fair');
    assert.ok(f('knee_sag').improve.includes('lock back'));
    assert.ok(r.score != null && r.score > 0 && r.score < 100);
    assert.deepEqual(r.headline_metric, { label: 'Standing height', value: 160, unit: 'cm' });
    const res = (l: string) => r.results.find((x) => x.label === l)!;
    assert.equal(res('Leg length').value, '78.0 cm');
    assert.equal(res('Sitting-height ratio').value, '51.2%');
    const mo = -8.128741 + 0.0070346 * 13.5 * 82;
    assert.equal(res('Maturity offset').value, `${mo >= 0 ? '+' : '−'}${Math.abs(mo).toFixed(1)} years`);
    assert.ok(res('What this means for training'));
    assert.ok(r.refs.some((x) => x.key === 'moore15') && r.refs.some((x) => x.key === 'swain20') && r.refs.some((x) => x.key === 'kendall05'));
    assert.ok(r.limits.some((l) => l.includes('±0.5 years')));
    assert.ok(r.program.some((w) => w.items.some((i) => i.id === 'chin_tuck')));
    // every photo is reported on its own, in order
    assert.deepEqual(r.views!.map((v) => v.name), ['Front', 'Back', 'Side: left', 'Side: right']);
    assert.equal(r.views![0].measures.find((m) => m.label === 'Shoulder level')!.value, 'left 4° higher');
    assert.equal(r.views![2].measures.find((m) => m.label === 'Knee (side view)')!.value, '8° pushed back');
    assert.ok(!r.limits.some((l) => l.includes('Not every view')));
    const partial = evaluate(MovementSummary.parse({ ...base, posture: { views: { front: { shoulders: 2 } } } }));
    assert.ok(partial.limits.some((l) => l.includes('missing: back, side: left, side: right')));
  });

  it('adults get height but no growth-spurt estimate', () => {
    const r = evaluate(MovementSummary.parse({ ...base, view: 'side', posture: { height: { standing_cm: 180, sitting_cm: 92, age_y: 30, sex: 'M' } } }));
    assert.equal(r.score, null);
    assert.ok(!r.results.some((x) => x.label === 'Maturity offset'));
    assert.equal(r.program.length, 0);
  });

  it('rejects a sitting height measured from the floor without the bench', () => {
    assert.throws(() => MovementSummary.parse({ ...base, posture: { height: { standing_cm: 160, sitting_cm: 125 } } }));
    assert.throws(() => MovementSummary.parse({ ...base, posture: { height: { standing_cm: 164, sitting_cm: 100 } } }), 'a 61% ratio is a floor measurement');
  });

  it('tracks growth between checks on the client profile', async () => {
    freshDb();
    const c = await db().insert('customers', { full_name: 'Riley Junior', email: 'riley@example.com', source: 'walk_in' });
    const cookie = await adminCookie('staff');
    const make = async (cm: number) => {
      const sess = await movementSession(cookie, c.id);
      return { sess, t: await sess.add({ ...base, view: 'side', posture: { height: { standing_cm: cm, sitting_cm: 78, age_y: 12.6, sex: 'F' } } }) };
    };
    const first = await make(150);
    // pretend the first check was 6 months ago
    await db().update('movement_analyses', first.t.test.id, { created_at: new Date(Date.now() - 182.6 * 864e5).toISOString() });
    const second = await make(154);
    const g = second.t.rubric.results.find((x) => x.label === 'Growth since last measure')!;
    assert.equal(g.value, '+4.0 cm');
    const html = await second.sess.finishHtml();
    assert.ok(html.includes('Your progress') && html.includes('150 cm') && html.includes('154 cm'));
  });
});
