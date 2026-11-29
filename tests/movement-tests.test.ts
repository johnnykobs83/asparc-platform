import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { POST as createPOST } from '../app/api/admin/movement/route';
import { POST as finalizePOST } from '../app/api/admin/movement/[id]/finalize/route';
import { GET as reportGET } from '../app/report/movement/[token]/route';
import { evaluate, fitSprint, jumpHeightCm } from '../lib/movement/rubric';
import { db } from '../lib/db';
import { adminCookie, ctx, freshDb, req } from './helpers';

/** Split times from the sprint model itself, so the fit must recover vmax and tau. */
const splits = (vmax: number, tau: number, cones: number[]) =>
  cones.map((d) => {
    if (d === 0) return 0;
    let lo = 0, hi = 20;
    for (let i = 0; i < 60; i++) { const t = (lo + hi) / 2; vmax * (t + tau * Math.exp(-t / tau) - tau) < d ? (lo = t) : (hi = t); }
    return (lo + hi) / 2;
  });

describe('jump and sprint tests', () => {
  it('jump height from flight time (h = g·t²/8)', () => {
    assert.ok(Math.abs(jumpHeightCm(0.5) - 30.66) < 0.01);
    const r = evaluate({ movement: 'jump', view: 'side', duration_s: 3, quality: 0.9, scale: 8, jump: { kind: 'cmj', jumps: [{ flight_s: 0.5 }, { flight_s: 0.52 }], landingKnee: 85 } } as never);
    assert.equal(r.headline_metric!.unit, 'cm');
    assert.ok(Math.abs(r.headline_metric!.value - 33.2) < 0.1);
    assert.ok(r.results.some((x) => x.label === 'Average of 2 jumps'));
    assert.equal(r.findings[0].key, 'soft');
    assert.equal(r.band, 'Excellent', 'only the landing is rated');
    assert.ok(r.program.some((w) => w.items.some((i) => i.id === 'pogo')));
  });

  it('drop jump: reactive strength index = height ÷ contact time', () => {
    const r = evaluate({ movement: 'djump', view: 'side', duration_s: 3, quality: 0.9, scale: 8, jump: { kind: 'dj', jumps: [{ flight_s: 0.45, contact_s: 0.2 }] } } as never);
    assert.equal(r.headline_metric!.label, 'Best RSI');
    assert.ok(Math.abs(r.headline_metric!.value - jumpHeightCm(0.45) / 100 / 0.2) < 0.01);
    assert.equal(r.score, null);
  });

  it('normal-speed video is flagged as low precision', () => {
    const r = evaluate({ movement: 'jump', view: 'side', duration_s: 3, quality: 0.9, scale: 1, jump: { kind: 'cmj', jumps: [{ flight_s: 0.5 }] } } as never);
    assert.ok(r.limits.some((l) => l.includes('±0.03 s')));
  });

  it('sprint: the model fit recovers top speed and acceleration from splits', () => {
    const cones = [0, 5, 10, 20, 30];
    const fit = fitSprint(cones, splits(9, 1.2, cones))!;
    assert.ok(Math.abs(fit.vmax - 9) < 0.05 && Math.abs(fit.tau - 1.2) < 0.02, JSON.stringify(fit));
    const t = splits(9, 1.2, cones);
    const r = evaluate({ movement: 'sprint', view: 'side', duration_s: 6, quality: 1, scale: 8, sprint: { cones, times: t, stop_s: t[4] + 1.5, body_mass_kg: 70 } } as never);
    const top = r.results.find((x) => x.label === 'Modelled top speed')!;
    assert.equal(top.value, '32.4 km/h');
    assert.equal(r.results.find((x) => x.label === 'Maximum acceleration')!.value, '7.5 m/s²');
    assert.ok(r.results.find((x) => x.label === 'Deceleration'));
    assert.ok(r.results.find((x) => x.label === 'Peak horizontal force (estimate)'));
    assert.equal(r.score, null);
    assert.ok(r.program.some((w) => w.items.some((i) => i.id === 'decel')));
  });

  it('sprint without a standing start still reports sections, without the model', () => {
    const r = evaluate({ movement: 'sprint', view: 'side', duration_s: 3, quality: 1, scale: 8, sprint: { cones: [10, 20], times: [0, 1.1] } } as never);
    assert.equal(r.results[0].value, '1.10 s');
    assert.ok(r.results.some((x) => x.label === 'Speed model' && x.value === 'not fitted'));
  });
});

describe('progress over time on the report', () => {
  beforeEach(() => freshDb());
  it('a second test shows the first in "Your progress"', async () => {
    const c = await db().insert('customers', { full_name: 'Jordan Athlete', email: 'jordan@example.com', source: 'walk_in' });
    const cookie = await adminCookie('staff');
    const make = async (flight: number) => {
      const r = (await (await createPOST(req('/api/admin/movement', { cookie, body: { customer_id: c.id, athlete_name: 'Jordan Athlete', storage_consent: false, summary: { movement: 'jump', view: 'side', duration_s: 3, quality: 0.9, scale: 8, jump: { kind: 'cmj', jumps: [{ flight_s: flight }] } } } }))).json()) as { analysis: { id: string }; history: unknown[] };
      return r;
    };
    const first = await make(0.5);
    assert.equal(first.history.length, 0);
    const second = await make(0.55);
    assert.equal(second.history.length, 1);
    const fin = (await (await finalizePOST(req('/x', { cookie, body: {} }), ctx(second.analysis.id))).json()) as { link: string };
    const html = await (await reportGET(req('/r'), { params: Promise.resolve({ token: fin.link.split('/report/movement/')[1] }) })).text();
    assert.ok(html.includes('Your progress') && html.includes('30.7 cm') && html.includes('37.1 cm') && html.includes('Your results'));
  });
});
