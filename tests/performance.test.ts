import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { GET as overviewGET } from '../app/api/admin/performance/route';
import { POST as teamPOST } from '../app/api/admin/performance/teams/route';
import { DELETE as teamDELETE, PATCH as teamPATCH } from '../app/api/admin/performance/teams/[id]/route';
import { POST as athletePOST } from '../app/api/admin/performance/athletes/route';
import { POST as sessionPOST } from '../app/api/admin/performance/sessions/route';
import { DELETE as sessionDELETE, GET as sessionGET } from '../app/api/admin/performance/sessions/[id]/route';
import { POST as resultsPOST } from '../app/api/admin/performance/sessions/[id]/results/route';
import { POST as composePOST } from '../app/api/admin/performance/sessions/[id]/reports/route';
import { GET as reportDetailGET, PATCH as reportPATCH } from '../app/api/admin/performance/reports/[id]/route';
import { POST as sendPOST } from '../app/api/admin/performance/reports/[id]/send/route';
import { POST as programPOST } from '../app/api/admin/performance/reports/[id]/program/route';
import { GET as squadGET } from '../app/api/admin/performance/squad/route';
import { GET as pageGET } from '../app/report/performance/[token]/route';
import { POST as optInPOST } from '../app/api/performance/opt-in/route';
import { GET as joinGET } from '../app/join/[token]/route';
import { POST as joinPOST } from '../app/api/performance/join/route';
import { GET as testsGET, POST as testsPOST } from '../app/api/admin/performance/tests/route';
import { DELETE as testDELETE, PATCH as testPATCH } from '../app/api/admin/performance/tests/[id]/route';
import { GET as historyGET } from '../app/api/admin/performance/athletes/[customerId]/route';
import { GET as clientsGET } from '../app/api/admin/performance/clients/route';
import { PATCH as sessionPATCH } from '../app/api/admin/performance/sessions/[id]/route';
import { createClient } from '../lib/clients/service';
import { EXERCISES, REFS, TESTS, type PercentileNorm } from '../lib/performance/catalog';
import { ageOn, evaluate, loadVelocity, progress, rast } from '../lib/performance/evaluate';
import { TEST } from '../lib/performance/catalog';
import { db } from '../lib/db';
import { adminCookie, ctx, freshDb, mockFetch, req } from './helpers';

const RESEND = { RESEND_API_KEY: 're_test_key', RESEND_FROM: 'ASPARC <hello@asparc.com.au>' };
const tokenOf = (link: string) => link.split('/report/performance/')[1];
const tk = (token: string) => ({ params: Promise.resolve({ token }) });

describe('performance catalog: every rating is sourced', () => {
  it('references, exercises and norms are complete and consistent', () => {
    for (const t of TESTS) {
      for (const n of t.norms) assert.ok(REFS[n.ref], `${t.key}: norm ref ${n.ref}`);
      assert.ok(REFS[t.noise.ref], `${t.key}: noise ref ${t.noise.ref}`);
      if (t.whyRef) assert.ok(REFS[t.whyRef], `${t.key}: why ref ${t.whyRef}`);
      for (const e of t.exercises) assert.ok(EXERCISES[e], `${t.key}: exercise ${e}`);
      if (t.pair) assert.equal(TEST[t.pair].pair, t.key, `${t.key}: pair is two-way`);
    }
    for (const [id, e] of Object.entries(EXERCISES)) if (e.ref) assert.ok(REFS[e.ref], `exercise ${id}: ref ${e.ref}`);
  });

  it('percentile tables run the right way (higher percentiles are better results)', () => {
    for (const t of TESTS) for (const n of t.norms.filter((x): x is PercentileNorm => x.kind === 'percentile')) {
      for (const [age, c] of Object.entries(n.byAge)) {
        const ps = Object.keys(c).map(Number).sort((a, b) => a - b);
        for (let i = 1; i < ps.length; i++) {
          const ok = t.higher ? c[ps[i]] >= c[ps[i - 1]] : c[ps[i]] <= c[ps[i - 1]];
          assert.ok(ok, `${t.key} ${n.ref} age ${age}: P${ps[i - 1]}→P${ps[i]}`);
        }
      }
    }
  });
});

describe('performance rubric', () => {
  it('rates a 14-year-old boy’s sprint against academy footballers of his age (Nowak 2025)', () => {
    const ev = evaluate({ sprint_10m: { value: 1.8 }, sprint_30m: { value: 4.6 } }, { sex: 'M', age: 14, firstName: 'Ari', bodyMass: null });
    const speed = ev.domains.find((d) => d.domain === 'speed')!;
    const ten = speed.findings.find((f) => f.key === 'sprint_10m')!;
    assert.equal(ten.status, 'good');
    assert.match(ten.value, /between the 50th and 75th percentile/);
    assert.equal(ten.basis, 'research');
    assert.equal(ten.ref, 'nowak25');
    const thirty = speed.findings.find((f) => f.key === 'sprint_30m')!;
    assert.equal(thirty.status, 'work', '4.60 s sits between P10 (4.663 s) and P25 (4.500 s): below the lower reference');
    assert.match(thirty.value, /between the 10th and 25th percentile/);
    assert.ok(speed.limits.some((l) => /Early developers/.test(l)), 'youth norms carry the maturity caveat');
    assert.ok(speed.refs.some((r) => r.key === 'nowak25'));
  });

  it('never rates adults or girls against the boys’ academy sprint table: tracks them against themselves', () => {
    const adult = evaluate({ sprint_10m: { value: 1.7 } }, { sex: 'M', age: 25, firstName: 'Max', bodyMass: null });
    const girl = evaluate({ sprint_10m: { value: 1.9 } }, { sex: 'F', age: 14, firstName: 'Mia', bodyMass: null });
    for (const ev of [adult, girl]) {
      const sp = ev.domains[0];
      assert.equal(sp.findings.length, 0);
      assert.equal(sp.score, null);
      assert.match(sp.results[0].note!, /baseline/);
    }
  });

  it('uses Eurofit norms for girls’ sit-and-reach and broad jump; male pro hip ranges only for men', () => {
    const ev = evaluate({ sit_and_reach: { value: 10 }, broad_jump: { value: 160 }, hip_ir_left: { value: 30 }, hip_ir_right: { value: 22 } }, { sex: 'F', age: 15, firstName: 'Zoe', bodyMass: null });
    const mob = ev.domains.find((d) => d.domain === 'mobility')!;
    assert.equal(mob.findings.find((f) => f.key === 'sit_and_reach')!.status, 'work', '10 cm is below P10 (16.4 cm) for 15-year-old girls');
    assert.ok(!mob.findings.some((f) => f.key === 'hip_ir_left'), 'no female norm for hip rotation');
    assert.equal(mob.findings.find((f) => f.key === 'hip_ir_left_sym')!.status, 'fair', '8° difference is beyond the 5° noise');
    const pw = ev.domains.find((d) => d.domain === 'power')!;
    assert.equal(pw.findings[0].status, 'good', '160 cm is above the girls’ P50 (153.9 cm)');
  });

  it('knee-to-wall: ASPARC target plus left–right difference against measurement error', () => {
    const ev = evaluate({ knee_to_wall_left: { value: 12 }, knee_to_wall_right: { value: 7.5 } }, { sex: 'M', age: 30, firstName: 'Tom', bodyMass: null });
    const f = ev.domains[0].findings;
    assert.equal(f.find((x) => x.key === 'knee_to_wall_left')!.status, 'good');
    assert.equal(f.find((x) => x.key === 'knee_to_wall_right')!.status, 'work');
    const sym = f.find((x) => x.key === 'knee_to_wall_left_sym')!;
    assert.equal(sym.status, 'fair');
    assert.match(sym.improve, /right side/);
    assert.ok(ev.domains[0].program.flatMap((w) => w.items).some((i) => i.id === 'ankle_mob'));
  });

  it('strength: Suchomel phases for adults, not rated for juniors; VBT 1RM at 0.32 m/s', () => {
    const lv = loadVelocity([{ load: 40, velocity: 1.2 }, { load: 80, velocity: 0.8 }])!;
    assert.equal(Math.round(lv.e1rm), 128);
    const adult = evaluate({ back_squat_1rm: { value: 160 }, body_mass_kg: { value: 80 } }, { sex: 'M', age: 24, firstName: 'Lee', bodyMass: null });
    const rel = adult.domains.find((d) => d.domain === 'strength')!.findings.find((f) => f.key === 'relative_strength')!;
    assert.equal(rel.status, 'good');
    assert.match(rel.value, /2\.00 × body mass/);
    const junior = evaluate({ squat_lv: { value: 0, extra: { points: [{ load: 40, velocity: 1.2 }, { load: 80, velocity: 0.8 }] } }, body_mass_kg: { value: 64 } }, { sex: 'M', age: 16, firstName: 'Jo', bodyMass: null });
    const st = junior.domains.find((d) => d.domain === 'strength')!;
    assert.equal(st.findings.length, 0);
    assert.ok(st.results.some((r) => /Not rated for under-18s/.test(r.note ?? '')));
    assert.ok(st.results.some((r) => r.value === '128.0 kg'));
  });

  it('RAST power and decrement; progress judged against measurement noise; growth-spurt timing', () => {
    const r = rast([5.0, 5.1, 5.2, 5.3, 5.4, 5.5], 70)!;
    assert.equal(r.best, 5);
    assert.equal(Math.round(r.peakPower!), Math.round((70 * 35 * 35) / 125));
    assert.ok(r.decrement > 4 && r.decrement < 6);
    assert.match(progress(TEST.sprint_10m, 1.79, [{ date: '2026-09-01', value: 1.8 }])!.text, /within measurement noise/);
    assert.equal(progress(TEST.sprint_10m, 1.7, [{ date: '2026-09-01', value: 1.8 }])!.change, 'better');
    assert.equal(progress(TEST.broad_jump, 180, [{ date: '2026-09-01', value: 200 }])!.change, 'worse');
    const ev = evaluate({ height_cm: { value: 160 }, sitting_height_cm: { value: 82 }, body_mass_kg: { value: 50 } }, { sex: 'M', age: 13, firstName: 'Ben', bodyMass: null });
    assert.ok(ev.maturity && ev.maturity.offset < 0);
    assert.ok(ev.domains[0].results.some((x) => x.label === 'Maturity offset'));
    assert.equal(ageOn('2010-12-19', '2026-12-18'), 15);
    assert.equal(ageOn('2010-12-18', '2026-12-18'), 16);
  });
});

describe('performance testing: sessions, reports, links and buying programs', () => {
  beforeEach(() => freshDb(RESEND));

  async function setup() {
    const cookie = await adminCookie('staff');
    const speed = await db().insert('services', { slug: 'speed-development', name: 'Speed Development', category: 'performance', summary: 'Acceleration and top-speed coaching.', duration_minutes: 60, price_cents: 15000, price_unit: 'per session', price_status: 'approved', availability: 'available', bookable: true, payment_link_url: 'https://buy.stripe.com/test_speed', is_public: true, sort_order: 1 });
    const flagship = await db().insert('services', { slug: 'individual-high-performance-6-week', name: 'Individual 6-Week High-Performance Program', category: 'performance', summary: 'Six weeks, fully coached.', duration_minutes: null, price_cents: 77000, price_unit: 'for the 6-week program', price_status: 'approved', availability: 'available', bookable: false, payment_link_url: 'https://buy.stripe.com/test_hp6', is_public: true, sort_order: 2 });
    await db().insert('services', { slug: 'academy-draft', name: 'Draft thing', category: 'academy', summary: 'x', duration_minutes: null, price_cents: 100, price_unit: null, price_status: 'draft', availability: 'available', bookable: false, payment_link_url: 'https://buy.stripe.com/x', is_public: false, sort_order: 3 });
    const team = ((await (await teamPOST(req('/x', { cookie, body: { name: 'U16 Boys', age_group: 'U16' } }))).json()) as { team: { id: string } }).team;
    const ath = ((await (await athletePOST(req('/x', { cookie, body: { client: { full_name: 'Ari Player', email: 'ari@example.com', date_of_birth: '2012-03-01' }, team_id: team.id, sex: 'M', position: 'Winger' } }))).json()) as { athlete: { customer_id: string; age: number } }).athlete;
    return { cookie, team, ath, speed, flagship };
  }

  it('runs a session end to end: results → report → link → program → buy', async () => {
    const { cookie, team, ath, speed, flagship } = await setup();
    assert.equal(ath.age, 14);
    const s = ((await (await sessionPOST(req('/x', { cookie, body: { name: 'Pre-season', team_id: team.id, date: '2026-12-10', tests: ['sprint_10m', 'sprint_30m', 'broad_jump'] } }))).json()) as { session: { id: string; athlete_ids: string[] } }).session;
    assert.deepEqual(s.athlete_ids, [ath.customer_id], 'the team’s athletes join automatically');

    const saved = (await (await resultsPOST(req('/x', { cookie, body: { results: [
      { customer_id: ath.customer_id, test_key: 'sprint_10m', trials: [2.12, 2.08, 2.1] },
      { customer_id: ath.customer_id, test_key: 'sprint_30m', value: 4.9 },
      { customer_id: ath.customer_id, test_key: 'broad_jump', value: 999 },
    ] } }), ctx(s.id))).json()) as { saved: number; errors: { message: string }[] };
    assert.equal(saved.saved, 2);
    assert.match(saved.errors[0].message, /between/);
    const detail = (await (await sessionGET(req('/x', { cookie }), ctx(s.id))).json()) as { results: { test_key: string; value: number }[]; session: { status: string } };
    assert.equal(detail.results.find((r) => r.test_key === 'sprint_10m')!.value, 2.08, 'best of trials (lower is better)');
    assert.equal(detail.session.status, 'in_progress');

    const comp = (await (await composePOST(req('/x', { cookie, body: {} }), ctx(s.id))).json()) as { reports: { id: string; offer_service_ids: string[]; status: string }[] };
    const rep = comp.reports[0];
    assert.equal(rep.status, 'ready');
    assert.deepEqual(rep.offer_service_ids, [speed.id, flagship.id], 'weak speed → Speed Development, then the flagship; drafts never offered');

    const d = (await (await reportDetailGET(req('/x', { cookie }), ctx(rep.id))).json()) as { evaluation: { domains: { domain: string; score: number }[] }; services: { id: string }[]; report: { program: { items: { id: string }[] }[] } };
    assert.equal(d.evaluation.domains.find((x) => x.domain === 'speed')!.score, 0, 'both sprints below the 10th–25th percentile for 14');
    assert.equal(d.services.length, 2);

    // Offers are limited to purchasable services.
    const draft = (await db().findOne('services', { slug: 'academy-draft' }))!;
    assert.equal((await reportPATCH(req('/x', { method: 'PATCH', cookie, body: { offer_service_ids: [draft.id] } }), ctx(rep.id))).status, 422);

    // Link + email.
    const calls = mockFetch([[/api\.resend\.com/, () => ({ body: { id: 'em_1' } })]]);
    const sent = (await (await sendPOST(req('/x', { cookie, body: { send_email: true } }), ctx(rep.id))).json()) as { link: string; email: string };
    assert.equal(sent.email, 'sent');
    assert.equal((calls[0].body as { to: string[] }).to[0], 'ari@example.com');
    const html = await (await pageGET(req('/r'), tk(tokenOf(sent.link)))).text();
    assert.match(html, /Performance testing report/);
    assert.match(html, /male academy footballers of your age/);
    assert.match(html, /Buy Speed Development/);
    assert.match(html, /Nowak M/);
    assert.doesNotMatch(html, /Your 4-week program/, 'program hidden until shared');

    // Program: hidden until shared, then the athlete can start it.
    const token = tokenOf(sent.link);
    assert.equal((await optInPOST(req('/x', { body: { token, choice: 'program' } }))).status, 409);
    const ids = d.report.program.flatMap((w) => w.items.map((i) => i.id)).slice(0, 3);
    assert.equal((await programPOST(req('/x', { cookie, body: { items: ids } }), ctx(rep.id))).status, 200);
    assert.match(await (await pageGET(req('/r'), tk(token))).text(), /Your 4-week program/);

    // Buying: only offered services, redirect to Stripe, staff notified.
    assert.equal((await optInPOST(req('/x', { body: { token, choice: 'buy', service_id: draft.id } }))).status, 404);
    const buy = (await (await optInPOST(req('/x', { body: { token, choice: 'buy', service_id: speed.id } }))).json()) as { redirect: string };
    assert.equal(buy.redirect, 'https://buy.stripe.com/test_speed');
    const r = (await db().get('perf_reports', rep.id))!;
    assert.equal(r.purchase_service_id, speed.id);
    assert.ok((await db().list('notifications', {})).some((n) => /went to pay for Speed Development/.test(n.title)));

    // Squad view and leaderboards.
    const squad = (await (await squadGET(req(`/x?team_id=${team.id}`, { cookie }))).json()) as { athletes: { profile: Record<string, number>; flags: string[] }[]; leaderboards: { test_key: string }[] };
    assert.equal(squad.athletes[0].profile.speed, 0);
    assert.ok(squad.athletes[0].flags.includes('10 m sprint'));
    assert.ok(squad.leaderboards.some((l) => l.test_key === 'sprint_10m'));
  });

  it('progress compares with the athlete’s previous session', async () => {
    const { cookie, ath } = await setup();
    for (const [date, v] of [['2026-09-01', 2.2], ['2026-12-01', 2.05]] as const) {
      const s = ((await (await sessionPOST(req('/x', { cookie, body: { name: `S ${date}`, date, athlete_ids: [ath.customer_id], tests: ['sprint_10m'] } }))).json()) as { session: { id: string } }).session;
      await resultsPOST(req('/x', { cookie, body: { results: [{ customer_id: ath.customer_id, test_key: 'sprint_10m', value: v }] } }), ctx(s.id));
      const rep = ((await (await composePOST(req('/x', { cookie, body: {} }), ctx(s.id))).json()) as { reports: { id: string }[] }).reports[0];
      const d = (await (await reportDetailGET(req('/x', { cookie }), ctx(rep.id))).json()) as { evaluation: { domains: { findings: { progress?: string }[] }[] } };
      const p = d.evaluation.domains[0].findings[0].progress;
      if (date === '2026-09-01') assert.equal(p, undefined);
      else assert.match(p!, /−0\.15 s since 1 Sept 2026: a real improvement/);
    }
  });

  it('team sign-up link: athletes add themselves; under-18s need a parent; staff can close the link', async () => {
    const { cookie, team } = await setup();
    const t = ((await (await teamPATCH(req('/x', { method: 'PATCH', cookie, body: { signup_open: true } }), ctx(team.id))).json()) as { team: { signup_link: string } }).team;
    const token = t.signup_link.split('/join/')[1];
    assert.equal((await joinGET(req('/j'), tk(token))).status, 200);
    const base = { token, full_name: 'Kid Player', email: 'kid@example.com', date_of_birth: '2013-05-05', sex: 'M', consent_contact: true };
    const noParent = await joinPOST(req('/x', { body: base }));
    assert.equal(noParent.status, 422);
    assert.ok(((await noParent.json()) as { fields: Record<string, string> }).fields.guardian_name);
    assert.equal((await joinPOST(req('/x', { body: { ...base, guardian_name: 'Parent Player', guardian_consent: true } }))).status, 201);
    const c = (await db().findOne('customers', { email: 'kid@example.com' }))!;
    const p = (await db().findOne('perf_athletes', { customer_id: c.id }))!;
    assert.equal(p.team_id, team.id);
    assert.match(p.notes!, /Parent Player/);
    await teamPATCH(req('/x', { method: 'PATCH', cookie, body: { signup_open: false } }), ctx(team.id));
    assert.equal((await joinGET(req('/j'), tk(token))).status, 404);
    assert.equal((await joinPOST(req('/x', { body: { ...base, email: 'b@example.com', date_of_birth: '1990-01-01' } }))).status, 404);
  });

  it('permissions: staff run sessions; only the owner deletes', async () => {
    const { cookie, team } = await setup();
    const s = ((await (await sessionPOST(req('/x', { cookie, body: { name: 'Xmas test', date: '2026-12-10', tests: [] } }))).json()) as { session: { id: string } }).session;
    assert.equal((await sessionDELETE(req('/x', { method: 'DELETE', cookie }), ctx(s.id))).status, 403);
    assert.equal((await teamDELETE(req('/x', { method: 'DELETE', cookie }), ctx(team.id))).status, 403);
    const owner = await adminCookie('owner');
    assert.equal((await sessionDELETE(req('/x', { method: 'DELETE', cookie: owner }), ctx(s.id))).status, 200);
    assert.equal((await overviewGET(req('/x'))).status, 401);
    const o = (await (await overviewGET(req('/x', { cookie }))).json()) as { teams: unknown[]; athletes: unknown[] };
    assert.equal(o.teams.length, 1);
    assert.equal(o.athletes.length, 1);
  });
});

describe('performance testing: tests staff build, and results on the client profile', () => {
  beforeEach(() => freshDb(RESEND));

  const hop = {
    name: 'Single-leg hop for distance', short: 'SL hop', domain: 'power', unit: 'cm', higher: true, dp: 0, min_value: 20, max_value: 300,
    trials: 'best', bilateral: true, noise: { type: 'pct', value: 5, source: null },
    norms: [
      { kind: 'cut', basis: 'research', source: 'Example A, et al. Hop norms. J Test 2020;1:1-9.', population: 'adult male footballers', sex: 'M', min_age: 18, good: 180, fair: 160 },
      { kind: 'percentile', basis: 'coaching', source: null, population: null, sex: 'any', rows: [{ age: 15, p10: 110, p25: 125, p50: 140, p75: 155, p90: 170 }] },
    ],
    protocol: { procedure: 'Hop forward on one leg, stick the landing for 2 s.' }, why: 'Single-leg power for cutting and landing.', exercises: ['broad_stick'],
  };
  const tk2 = (customerId: string) => ({ params: Promise.resolve({ customerId }) });

  it('validates the parameters a coach enters', async () => {
    const cookie = await adminCookie('staff');
    const bad = async (patch: object) => {
      const r = await testsPOST(req('/x', { cookie, body: { ...hop, ...patch } }));
      assert.equal(r.status, 422);
      return Object.values(((await r.json()) as { fields: Record<string, string> }).fields).join(' | ');
    };
    assert.match(await bad({ norms: [{ ...hop.norms[0], source: null }] }), /needs its source/);
    assert.match(await bad({ norms: [{ ...hop.norms[0], good: 150, fair: 170 }] }), /“Good” must be at least as high/);
    assert.match(await bad({ norms: [{ ...hop.norms[1], rows: [{ age: 15, p25: 150, p50: 140 }] }] }), /higher percentiles must be bigger/);
    assert.match(await bad({ min_value: 300, max_value: 20 }), /highest plausible value/);
    assert.match(await bad({ norms: [{ ...hop.norms[0], good: 999 }] }), /inside the plausible range/);
    assert.match(await bad({ exercises: ['made_up'] }), /Unknown exercise/);
  });

  it('a built test works like a built-in one: picker, results grid, report, symmetry, sources', async () => {
    const cookie = await adminCookie('staff');
    const created = (await (await testsPOST(req('/x', { cookie, body: hop }))).json()) as { test: { id: string; key: string } };
    assert.equal(created.test.key, 'x_single_leg_hop_for_dista');
    const k = created.test.key;
    const ath = ((await (await athletePOST(req('/x', { cookie, body: { client: { full_name: 'Sam Senior', email: 'sam@example.com', date_of_birth: '1998-02-02' }, sex: 'M' } }))).json()) as { athlete: { customer_id: string } }).athlete;
    assert.equal((await sessionPOST(req('/x', { cookie, body: { name: 'Bad', date: '2026-12-10', athlete_ids: [ath.customer_id], tests: ['x_nope'] } }))).status, 422);
    const s = ((await (await sessionPOST(req('/x', { cookie, body: { name: 'Hops', date: '2026-12-10', athlete_ids: [ath.customer_id], tests: [`${k}_left`, `${k}_right`, 'sprint_10m'] } }))).json()) as { session: { id: string } }).session;
    const saved = (await (await resultsPOST(req('/x', { cookie, body: { results: [
      { customer_id: ath.customer_id, test_key: `${k}_left`, trials: [170, 185] },
      { customer_id: ath.customer_id, test_key: `${k}_right`, value: 150 },
      { customer_id: ath.customer_id, test_key: `${k}_right`, value: 999 },
    ] } }), ctx(s.id))).json()) as { saved: number; errors: { message: string }[] };
    assert.equal(saved.saved, 2);
    assert.match(saved.errors[0].message, /between 20 and 300 cm/);
    const rep = ((await (await composePOST(req('/x', { cookie, body: {} }), ctx(s.id))).json()) as { reports: { id: string }[] }).reports[0];
    const d = (await (await reportDetailGET(req('/x', { cookie }), ctx(rep.id))).json()) as { evaluation: { domains: { domain: string; findings: { key: string; status: string; basis: string; value: string; target: string }[]; refs: { text: string }[] }[] } };
    const power = d.evaluation.domains.find((x) => x.domain === 'power')!;
    const L = power.findings.find((f) => f.key === `${k}_left`)!, R = power.findings.find((f) => f.key === `${k}_right`)!;
    assert.equal(L.status, 'good');
    assert.equal(L.basis, 'research');
    assert.match(L.value, /185 cm/);
    assert.match(L.target, /≥ 180 cm good · 160 cm–180 cm fair · adult male footballers/);
    assert.equal(R.status, 'work');
    const lsi = power.findings.find((f) => f.key === `${k}_left_lsi`)!;
    assert.equal(lsi.status, 'fair');
    assert.match(lsi.value, /81% \(weaker: right\)/);
    assert.ok(power.refs.some((r) => /Example A, et al\. Hop norms/.test(r.text)), 'the coach’s source is cited on the report');
    const link = ((await (await sendPOST(req('/x', { cookie, body: { send_email: false } }), ctx(rep.id))).json()) as { link: string }).link;
    const html = await (await pageGET(req('/r'), tk(tokenOf(link)))).text();
    assert.match(html, /Single-leg hop for distance \(left\)/);
    assert.match(html, /Example A, et al\. Hop norms/);

    // A 15-year-old is rated against the coach's own percentile table, labelled as ASPARC data.
    const kid = ((await (await athletePOST(req('/x', { cookie, body: { client: { full_name: 'Kim Junior', email: 'kim@example.com', date_of_birth: '2011-06-01' }, sex: 'F' } }))).json()) as { athlete: { customer_id: string } }).athlete;
    const s2 = ((await (await sessionPOST(req('/x', { cookie, body: { name: 'Junior hops', date: '2026-12-11', athlete_ids: [kid.customer_id], tests: [`${k}_left`] } }))).json()) as { session: { id: string } }).session;
    await resultsPOST(req('/x', { cookie, body: { results: [{ customer_id: kid.customer_id, test_key: `${k}_left`, value: 146 }] } }), ctx(s2.id));
    const r2 = ((await (await composePOST(req('/x', { cookie, body: {} }), ctx(s2.id))).json()) as { reports: { id: string }[] }).reports[0];
    const d2 = (await (await reportDetailGET(req('/x', { cookie }), ctx(r2.id))).json()) as { evaluation: { domains: { findings: { key: string; status: string; basis: string; value: string; target: string }[] }[] } };
    const f2 = d2.evaluation.domains[0].findings[0];
    assert.equal(f2.status, 'good');
    assert.equal(f2.basis, 'coaching');
    assert.match(f2.value, /between the 50th and 75th percentile/);
    assert.match(f2.target, /ASPARC’s own reference data/);

    // Once results exist: unit and direction are locked, delete is refused, archive works.
    assert.equal((await testPATCH(req('/x', { method: 'PATCH', cookie, body: { unit: 'm' } }), ctx(created.test.id))).status, 409);
    assert.equal((await testPATCH(req('/x', { method: 'PATCH', cookie, body: { name: 'SL hop (distance)', min_value: 10 } }), ctx(created.test.id))).status, 200);
    const owner = await adminCookie('owner');
    assert.equal((await testDELETE(req('/x', { method: 'DELETE', cookie }), ctx(created.test.id))).status, 403);
    assert.equal((await testDELETE(req('/x', { method: 'DELETE', cookie: owner }), ctx(created.test.id))).status, 409);
    await testPATCH(req('/x', { method: 'PATCH', cookie, body: { status: 'archived' } }), ctx(created.test.id));
    const list = (await (await testsGET(req('/x', { cookie }))).json()) as { tests: { status: string; in_use: boolean; name: string }[] };
    assert.deepEqual([list.tests[0].status, list.tests[0].in_use, list.tests[0].name], ['archived', true, 'SL hop (distance)']);

    // Every result sits on the athlete's client profile, grouped by test, with their reports.
    const h = (await (await historyGET(req('/x', { cookie }), tk2(ath.customer_id))).json()) as { tests: { test_key: string; name: string; custom: boolean; latest: { text: string }; rating: { status: string } | null; points: unknown[] }[]; reports: unknown[]; sessions: unknown[] };
    const left = h.tests.find((t) => t.test_key === `${k}_left`)!;
    assert.equal(left.name, 'SL hop (distance) (left)');
    assert.ok(left.custom);
    assert.equal(left.latest.text, '185 cm');
    assert.equal(left.rating!.status, 'good');
    assert.equal(h.reports.length, 1);
    assert.equal(h.sessions.length, 1);
  });

  it('a test with no results can be deleted, and leaves sessions clean', async () => {
    const cookie = await adminCookie('staff'), owner = await adminCookie('owner');
    const t = ((await (await testsPOST(req('/x', { cookie, body: { ...hop, name: 'Plank hold', short: 'Plank', domain: 'strength', unit: 's', bilateral: false, norms: [], min_value: 5, max_value: 600 } }))).json()) as { test: { id: string; key: string } }).test;
    const s = ((await (await sessionPOST(req('/x', { cookie, body: { name: 'Core', date: '2026-12-10', tests: [t.key, 'sprint_10m'] } }))).json()) as { session: { id: string } }).session;
    assert.equal((await testDELETE(req('/x', { method: 'DELETE', cookie: owner }), ctx(t.id))).status, 200);
    assert.deepEqual((await db().get('perf_sessions', s.id))!.tests, ['sprint_10m']);
  });

  it('progress on the client profile compares each result with the one before', async () => {
    const cookie = await adminCookie('staff');
    const ath = ((await (await athletePOST(req('/x', { cookie, body: { client: { full_name: 'Pat Progress', email: 'pat@example.com', date_of_birth: '2012-01-01' }, sex: 'M' } }))).json()) as { athlete: { customer_id: string } }).athlete;
    for (const [date, v] of [['2026-08-01', 2.2], ['2026-12-01', 2.0]] as const) {
      const s = ((await (await sessionPOST(req('/x', { cookie, body: { name: `S ${date}`, date, athlete_ids: [ath.customer_id], tests: ['sprint_10m'] } }))).json()) as { session: { id: string } }).session;
      await resultsPOST(req('/x', { cookie, body: { results: [{ customer_id: ath.customer_id, test_key: 'sprint_10m', value: v }] } }), ctx(s.id));
    }
    const h = (await (await historyGET(req('/x', { cookie }), tk2(ath.customer_id))).json()) as { tests: { points: { date: string }[]; change: { direction: string; text: string } }[] };
    assert.deepEqual(h.tests[0].points.map((p) => p.date), ['2026-08-01', '2026-12-01']);
    assert.equal(h.tests[0].change.direction, 'better');
    assert.equal((await historyGET(req('/x'), tk2(ath.customer_id))).status, 401);
  });
});

describe('performance testing: picking current clients', () => {
  beforeEach(() => freshDb(RESEND));

  it('finds any client and gives everyone tested a testing profile, so results land on their profile', async () => {
    const cookie = await adminCookie('staff');
    const a = await createClient({ full_name: 'Jordan Client', email: 'jordan@example.com', phone: '0412 345 678', date_of_birth: '2000-05-05' });
    const b = await createClient({ full_name: 'Riley Client', email: 'riley@example.com' });
    const c = await createClient({ full_name: 'Casey Member', email: 'casey@example.com' });
    const search = async (q: string) => ((await (await clientsGET(req(`/x?q=${encodeURIComponent(q)}`, { cookie }))).json()) as { clients: { id: string; full_name: string; athlete: unknown }[] }).clients;
    assert.deepEqual((await search('jordan')).map((x) => x.full_name), ['Jordan Client']);
    assert.deepEqual((await search('345 678')).map((x) => x.full_name), ['Jordan Client'], 'mobile search ignores spaces');
    assert.equal((await search('')).length, 3, 'empty search lists recent clients');
    assert.equal((await search('riley'))[0].athlete, null, 'not an athlete yet');
    assert.equal((await clientsGET(req('/x'))).status, 401);

    // A team session picks up the team plus any other clients picked.
    const team = ((await (await teamPOST(req('/x', { cookie, body: { name: 'Seniors' } }))).json()) as { team: { id: string } }).team;
    await athletePOST(req('/x', { cookie, body: { customer_id: c.id, team_id: team.id, sex: 'F' } }));
    const s = ((await (await sessionPOST(req('/x', { cookie, body: { name: 'Mixed day', team_id: team.id, date: '2026-12-18', athlete_ids: [a.id], tests: ['sprint_10m'] } }))).json()) as { session: { id: string; athlete_ids: string[] } }).session;
    assert.deepEqual(new Set(s.athlete_ids), new Set([c.id, a.id]));
    assert.ok(await db().findOne('perf_athletes', { customer_id: a.id }), 'a testing profile was created');
    assert.equal((await search('jordan'))[0].athlete !== null, true);

    // Adding a client to an existing session does the same.
    await sessionPATCH(req('/x', { method: 'PATCH', cookie, body: { athlete_ids: [...s.athlete_ids, b.id] } }), ctx(s.id));
    assert.ok(await db().findOne('perf_athletes', { customer_id: b.id }));
    await resultsPOST(req('/x', { cookie, body: { results: [{ customer_id: b.id, test_key: 'sprint_10m', value: 1.9 }] } }), ctx(s.id));
    const h = (await (await historyGET(req('/x', { cookie }), { params: Promise.resolve({ customerId: b.id }) })).json()) as { profile: { sex: string | null } | null; tests: { test_key: string }[]; sessions: { name: string }[] };
    assert.equal(h.tests[0].test_key, 'sprint_10m');
    assert.equal(h.sessions[0].name, 'Mixed day');
    assert.equal(h.profile!.sex, null);
    assert.equal((await sessionPOST(req('/x', { cookie, body: { name: 'Ghost', date: '2026-12-18', athlete_ids: ['00000000-0000-4000-8000-000000000000'], tests: [] } }))).status, 404);
  });
});
