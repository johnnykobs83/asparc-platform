import { maturityOffset, maturityStatus } from '../movement/rubric';
import { DOMAINS, EXERCISES, REFS, SQUAT_MVT, strengthPhase, TEST, TESTS, type CutNorm, type DomainKey, type PercentileNorm, type Sex, type TestDef } from './catalog';

/**
 * Performance Testing rubric. Deterministic, like the movement rubric: the same
 * results always give the same ratings, and every comment traces to a norm, a
 * stated ASPARC standard or the athlete's own previous results. The AI (if on)
 * only rewrites these findings in plain language.
 */

export type Status = 'good' | 'fair' | 'work' | 'na';
export interface Finding {
  key: string;
  label: string;
  value: string;
  target: string;
  basis: 'research' | 'coaching';
  status: Status;
  why: string;
  ref: string;
  strength: string;
  improve: string;
  exercises: string[];
  /** Change since the athlete's previous test, judged against measurement noise. */
  progress?: string;
}
export interface Result { label: string; value: string; note?: string }
export interface Week { weeks: string; focus: string; items: { id: string; name: string; dose: string; cue: string; ref?: string }[] }
export type Band = 'Excellent' | 'Good' | 'Fair' | 'Needs work' | 'Not rated';
export interface DomainRubric {
  domain: DomainKey;
  name: string;
  results: Result[];
  headline_metric: { label: string; value: number; unit: string } | null;
  score: number | null;
  band: Band;
  findings: Finding[];
  pros: string[];
  cons: string[];
  research: { text: string; ref: string }[];
  program: Week[];
  refs: { key: string; text: string }[];
  limits: string[];
}

export interface Entry {
  value: number;
  trials?: number[];
  /** RAST sprint times; VBT load–velocity points. */
  extra?: { points?: { load: number; velocity: number }[] } | null;
}
export interface Ctx {
  sex: Sex | null;
  /** Age at last birthday on the test date. */
  age: number | null;
  firstName: string;
  /** From this session's body mass entry, else the athlete's profile. */
  bodyMass: number | null;
}
export interface HistoryPoint { date: string; value: number }

const POINTS: Record<Status, number> = { good: 2, fair: 1, work: 0, na: 0 };
export const bandOf = (score: number | null): Band => (score == null ? 'Not rated' : score >= 85 ? 'Excellent' : score >= 70 ? 'Good' : score >= 50 ? 'Fair' : 'Needs work');

export function ageOn(dob: string | null | undefined, onDate: string): number | null {
  if (!dob || !/^\d{4}-\d{2}-\d{2}/.test(dob)) return null;
  const [y, m, d] = dob.slice(0, 10).split('-').map(Number);
  const [Y, M, D] = onDate.slice(0, 10).split('-').map(Number);
  const a = Y - y - (M < m || (M === m && D < d) ? 1 : 0);
  return a >= 0 && a < 110 ? a : null;
}

export const fmt = (t: TestDef, v: number) => `${v.toFixed(t.dp)}${t.unit ? (t.unit === '°' ? '°' : ` ${t.unit}`) : ''}`;
const better = (t: TestDef, a: number, b: number) => (t.higher ? a >= b : a <= b);
const ordinal = (n: number) => `${n}${n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th'}`;

/** The norm that fits this athlete (sex and age), or null: then we track the athlete against themselves. */
export function normFor(t: TestDef, ctx: Pick<Ctx, 'sex' | 'age'>): PercentileNorm | CutNorm | null {
  for (const n of t.norms) {
    if (n.sex !== 'any' && n.sex !== ctx.sex) continue;
    if (n.kind === 'percentile') {
      if (ctx.age != null && n.byAge[ctx.age]) return n;
    } else {
      if (n.minAge != null && (ctx.age == null || ctx.age < n.minAge)) continue;
      if (n.maxAge != null && (ctx.age == null || ctx.age > n.maxAge)) continue;
      return n;
    }
  }
  return null;
}

/** Where a result sits against an age-and-sex percentile table. */
export function ratePercentile(t: TestDef, n: PercentileNorm, age: number, v: number) {
  const c = n.byAge[age];
  const ps = Object.keys(c).map(Number).sort((a, b) => a - b);
  let at: number | null = null;
  for (const p of ps) if (better(t, v, c[p])) at = p;
  const lowRef = ps.includes(25) ? 25 : ps.includes(20) ? 20 : ps[0];
  const status: Status = at == null ? 'work' : at >= 50 ? 'good' : at >= lowRef ? 'fair' : 'work';
  const next = at == null ? ps[0] : ps[ps.indexOf(at) + 1];
  const where = at == null ? `below the ${ordinal(ps[0])} percentile` : next == null ? `above the ${ordinal(at)} percentile` : `between the ${ordinal(at)} and ${ordinal(next)} percentile`;
  const median = c[50];
  return { status, where, at, median, target: `Average (50th percentile) for ${n.population}: ${fmt(t, median)}` };
}

export function rateCut(t: TestDef, n: CutNorm, v: number) {
  const status: Status = better(t, v, n.good) ? 'good' : better(t, v, n.fair) ? 'fair' : 'work';
  return { status, target: `${n.target} · ${n.population}` };
}

/** Change since the last test, judged against the test's measurement noise. */
export function progress(t: TestDef, v: number, history: HistoryPoint[]): { text: string; change: 'better' | 'worse' | 'same' } | null {
  const last = history[history.length - 1];
  if (!last) return null;
  const diff = v - last.value;
  const noise = t.noise.abs ?? ((t.noise.pct ?? 0) / 100) * Math.abs(last.value);
  const date = new Date(last.date).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Australia/Melbourne' });
  const amount = `${diff >= 0 ? '+' : '−'}${Math.abs(diff).toFixed(t.dp)}${t.unit === '°' ? '°' : ` ${t.unit}`}`;
  if (Math.abs(diff) <= noise) return { text: `${amount} since ${date}: within measurement noise, so no real change`, change: 'same' };
  const up = t.higher ? diff > 0 : diff < 0;
  return { text: `${amount} since ${date}: a real ${up ? 'improvement' : 'drop'}`, change: up ? 'better' : 'worse' };
}

// ------------------------------------------------------------------ calculators
/** RAST (Zagatto et al. 2009): power = mass × distance² ÷ time³ for each 35 m sprint. */
export function rast(times: number[], mass: number | null, distance = 35) {
  const ts = times.filter((x) => isFinite(x) && x > 0);
  if (!ts.length) return null;
  const best = Math.min(...ts), slowest = Math.max(...ts), mean = ts.reduce((a, b) => a + b, 0) / ts.length;
  const powers = mass ? ts.map((x) => (mass * distance * distance) / x ** 3) : null;
  const peak = powers ? Math.max(...powers) : null, low = powers ? Math.min(...powers) : null;
  return {
    best, slowest, mean, total: ts.reduce((a, b) => a + b, 0),
    peakPower: peak, meanPower: powers ? powers.reduce((a, b) => a + b, 0) / powers.length : null,
    fatigueIndex: peak != null && low != null ? ((peak - low) / peak) * 100 : null,
    decrement: ((mean - best) / best) * 100,
  };
}

/** Least-squares load–velocity line; 1RM where it crosses the squat's velocity at 1RM. */
export function loadVelocity(points: { load: number; velocity: number }[], mvt = SQUAT_MVT) {
  const p = points.filter((x) => isFinite(x.load) && isFinite(x.velocity) && x.load > 0 && x.velocity > 0);
  if (p.length < 2) return null;
  const n = p.length, mx = p.reduce((a, x) => a + x.load, 0) / n, my = p.reduce((a, x) => a + x.velocity, 0) / n;
  const sxx = p.reduce((a, x) => a + (x.load - mx) ** 2, 0);
  if (sxx === 0) return null;
  const slope = p.reduce((a, x) => a + (x.load - mx) * (x.velocity - my), 0) / sxx;
  if (slope >= 0) return null;
  const intercept = my - slope * mx;
  const ssTot = p.reduce((a, x) => a + (x.velocity - my) ** 2, 0), ssRes = p.reduce((a, x) => a + (x.velocity - (slope * x.load + intercept)) ** 2, 0);
  return { slope, intercept, e1rm: (mvt - intercept) / slope, r2: ssTot === 0 ? 1 : 1 - ssRes / ssTot, n };
}

// ------------------------------------------------------------------ research lines shown per domain
const RESEARCH: Record<DomainKey, { text: string; ref: string }[]> = {
  speed: [
    { text: 'In 939 Norwegian players tested the same way, national-team and top-division players were 1–4% faster over 40 m than lower divisions and juniors.', ref: 'haugen13' },
    { text: 'Gains in lower-body strength carry over to faster sprinting.', ref: 'seitz14' },
    { text: 'Players who regularly reached close to top speed in training had much lower injury odds.', ref: 'malone17' },
  ],
  power: [
    { text: 'Plyometric training improved jumping and sprinting in young male footballers.', ref: 'ramirez20' },
    { text: 'Left–right differences in strength may hurt jumping and kicking, but the evidence is mixed.', ref: 'bishop18' },
    { text: 'Fixed cut-offs such as “10–15% asymmetry” are not well supported by evidence, so we track your own pattern over time.', ref: 'parkinson21' },
  ],
  agility: [
    { text: 'The T-test is highly reliable and separates athletes by level of sport participation.', ref: 'pauole00' },
    { text: 'Decelerations are frequent and demanding in games, so braking is trained, not just accelerating.', ref: 'harper18' },
  ],
  fitness: [
    { text: 'The higher the level of competition, the further players run in the Yo-Yo IR tests, and young players improve as they get older.', ref: 'bangsbo08' },
    { text: 'Across 248 studies, sub-elite male footballers averaged about 1,890 m on the Yo-Yo IR1.', ref: 'schmitz18' },
    { text: 'RAST power is related to lab sprint-power tests and to 35–400 m running performance.', ref: 'zagatto09' },
  ],
  mobility: [
    { text: 'Normal hip range in 394 professional male footballers: internal rotation 24–40°, external rotation 30–47°, abduction 42–57°, with little difference between legs.', ref: 'mosler16' },
    { text: 'Less ankle dorsiflexion was linked with stiffer landings (less knee bend).', ref: 'fong11' },
    { text: 'The knee-to-wall test is very reliable; differences under about 1–1.5 cm are within measurement error.', ref: 'chisholm12' },
  ],
  strength: [
    { text: 'Squatting at least twice body mass is linked with better sprint, jump and change-of-direction performance; below that, strength gains still transfer closely to performance.', ref: 'suchomel16' },
    { text: 'In 492 elite youth footballers, stronger squatters jumped higher and sprinted faster; none squatted more than twice body mass.', ref: 'keiner22' },
    { text: 'Bar speed predicts how close a load is to your max; the full back squat 1RM moves at about 0.32 m/s.', ref: 'sanchezmedina17' },
    { text: 'Stopping each set when bar speed drops about 20% gave similar strength gains to grinding to 40%, with better jump gains.', ref: 'pareja17' },
  ],
  body: [
    { text: 'Growth-spurt timing (maturity offset) can be estimated from age, height and sitting height.', ref: 'moore15' },
    { text: 'Matching training and competition to maturity, not just age (bio-banding), helps manage load during the growth spurt.', ref: 'cumming17' },
  ],
};
const BASE_PROGRAM: Record<DomainKey, string[]> = {
  speed: ['wall_drive', 'a_skip', 'flying', 'nordic'],
  power: ['cmj_ex', 'broad_stick', 'hurdle_hops'],
  agility: ['decel', 'lateral_bound', 'copenhagen'],
  fitness: ['hiit_15_15', 'tempo_runs'],
  mobility: ['ankle_mob', 'hip_9090'],
  strength: ['back_squat', 'split_squat', 'nordic'],
  body: [],
};
const MOBILITY_IDS = new Set(['ankle_mob', 'calf_stretch', 'hip_9090', 'hip_ir_mob', 'ham_floss', 'quad_stretch', 'thoracic_rot', 'lateral_lunge']);

export interface Evaluation {
  domains: DomainRubric[];
  /** Domain scores (0–100) for the radar, rated domains only. */
  profile: Partial<Record<DomainKey, number>>;
  maturity: { offset: number; status: string } | null;
}

/** Evaluates one athlete's session. `history` holds earlier results per test (oldest first, other sessions only). */
export function evaluate(entries: Record<string, Entry>, ctx: Ctx, history: Record<string, HistoryPoint[]> = {}, cat: { tests?: TestDef[]; refs?: Record<string, string> } = {}): Evaluation {
  const ALL = cat.tests ?? TESTS;
  const BY_KEY: Record<string, TestDef> = cat.tests ? Object.fromEntries(ALL.map((t) => [t.key, t])) : TEST;
  const REF = cat.refs ?? REFS;
  const has = (k: string) => entries[k] && isFinite(entries[k].value);
  const mass = has('body_mass_kg') ? entries.body_mass_kg.value : ctx.bodyMass;
  const youth = ctx.age != null && ctx.age < 18;
  const out: DomainRubric[] = [];
  const profile: Evaluation['profile'] = {};
  let maturity: Evaluation['maturity'] = null;

  for (const d of DOMAINS) {
    const tests = ALL.filter((t) => t.domain === d.key && has(t.key));
    if (!tests.length) continue;
    const findings: Finding[] = [], results: Result[] = [], limits: string[] = [], refKeys = new Set<string>();
    const research = [...RESEARCH[d.key]];
    let usedNorm = false;

    for (const t of tests) {
      const v = entries[t.key].value;
      const prog = progress(t, v, history[t.key] ?? []);
      const n = normFor(t, ctx);
      if (n) {
        if (n.kind === 'percentile') usedNorm = true;
        refKeys.add(n.ref);
        const r = n.kind === 'percentile' ? ratePercentile(t, n, ctx.age!, v) : rateCut(t, n, v);
        const where = 'where' in r ? ` (${r.where})` : '';
        findings.push({
          key: t.key, label: t.name, value: `${fmt(t, v)}${where}`, target: r.target,
          basis: n.kind === 'percentile' ? n.basis ?? 'research' : n.basis, status: r.status,
          why: `${t.why} Compared with ${n.population}.`, ref: n.ref,
          strength: `${t.name}: ${fmt(t, v)}, ${r.status === 'good' ? (n.kind === 'percentile' ? 'at or above average for your age' : 'meets the target') : 'on target'}.`,
          improve: `${t.name}: ${fmt(t, v)}${where}, ${r.status === 'work' ? 'a priority to improve' : 'room to improve'}.`,
          exercises: t.exercises, progress: prog?.text,
        });
      } else if (t.key !== 'rast' && t.key !== 'squat_lv' && t.key !== 'back_squat_1rm') {
        results.push({ label: t.name, value: fmt(t, v), note: prog?.text ?? 'First test: this is your baseline to beat.' });
      }
      if (t.whyRef) refKeys.add(t.whyRef);
    }

    // Left–right balance for paired tests.
    for (const t of tests.filter((x) => x.side === 'left' && x.pair && has(x.pair))) {
      const p = BY_KEY[t.pair!], L = entries[t.key].value, R = entries[p.key].value;
      const base = t.name.replace(/ \(left\)$/, '');
      if (t.domain === 'power') {
        const lsi = (Math.min(L, R) / Math.max(L, R)) * 100, weak = (t.higher ? L < R : L > R) ? 'left' : 'right';
        refKeys.add('parkinson21');
        findings.push({
          key: `${t.key}_lsi`, label: `${base}: left–right balance`, value: `${lsi.toFixed(0)}% (weaker: ${L === R ? 'neither' : weak})`,
          target: '≥ 90% of the stronger leg', basis: 'coaching', status: lsi >= 90 ? 'good' : 'fair',
          why: 'Each leg should produce similar power. 90% is a common benchmark, but it comes from injury rehab, and distance alone can hide differences in how each leg works.', ref: 'kotsifaki21',
          strength: `${base}: legs well balanced (${lsi.toFixed(0)}%).`, improve: `${base}: the ${weak} leg reaches ${lsi.toFixed(0)}% of the other; add extra single-leg work on the ${weak} side.`,
          exercises: t.exercises,
        });
        refKeys.add('kotsifaki21');
      } else {
        const diff = Math.abs(L - R), noise = Number((t.noise.abs ?? ((t.noise.pct ?? 0) / 100) * Math.max(Math.abs(L), Math.abs(R))).toFixed(t.dp)), tight = (t.higher ? L < R : L > R) ? 'left' : 'right';
        findings.push({
          key: `${t.key}_sym`, label: `${base}: left–right difference`, value: `${diff.toFixed(t.dp)}${t.unit === '°' ? '°' : ` ${t.unit}`} (L ${fmt(t, L)} · R ${fmt(p, R)})`,
          target: `≤ ${noise}${t.unit === '°' ? '°' : ` ${t.unit}`} (within measurement error)`, basis: t.noise.basis, status: diff <= noise ? 'good' : 'fair',
          why: 'Differences smaller than the test’s measurement error are not real differences. Larger ones are worth working on, on the tighter side.', ref: t.noise.ref,
          strength: `${base}: both sides match.`, improve: t.domain === 'mobility' ? `${base}: the ${tight} side is ${diff.toFixed(t.dp)}${t.unit === '°' ? '°' : ` ${t.unit}`} tighter; do extra mobility on that side.` : `${base}: the ${tight} side is ${diff.toFixed(t.dp)}${t.unit === '°' ? '°' : ` ${t.unit}`} behind; add extra work on that side.`,
          exercises: t.exercises,
        });
        refKeys.add(t.noise.ref);
      }
    }

    // Fitness: RAST breakdown.
    if (d.key === 'fitness' && has('rast')) {
      const e = entries.rast, r = rast(e.trials?.length ? e.trials : [e.value], mass);
      if (r) {
        refKeys.add('zagatto09');
        results.push({ label: 'RAST: best / mean sprint', value: `${r.best.toFixed(2)} s / ${r.mean.toFixed(2)} s`, note: progress(TEST.rast, r.mean, history.rast ?? [])?.text ?? 'First test: this is your baseline.' });
        results.push({ label: 'RAST: sprint decrement', value: `${r.decrement.toFixed(1)}%`, note: 'How much slower your average sprint was than your best. Lower means you hold your speed better.' });
        if (r.peakPower != null) results.push({ label: 'RAST: peak / mean power', value: `${Math.round(r.peakPower)} W / ${Math.round(r.meanPower!)} W`, note: `${(r.peakPower / mass!).toFixed(1)} W/kg peak.` });
        if (r.fatigueIndex != null) results.push({ label: 'RAST: fatigue index', value: `${r.fatigueIndex.toFixed(1)}%`, note: 'Drop from your most to least powerful sprint.' });
        else limits.push('Add body mass to the session to get RAST power and the fatigue index.');
      }
    }

    // Strength: relative strength and the Suchomel phases; VBT estimate.
    if (d.key === 'strength') {
      const lv = has('squat_lv') && entries.squat_lv.extra?.points ? loadVelocity(entries.squat_lv.extra.points) : null;
      if (lv) results.push({ label: 'Estimated back squat 1RM (bar speed)', value: `${lv.e1rm.toFixed(1)} kg`, note: `From ${lv.n} loads, line fit r² = ${lv.r2.toFixed(2)}${lv.r2 < 0.9 ? ' (a loose fit: repeat with more loads or steadier technique)' : ''}. Assumes 0.32 m/s at 1RM.` });
      else if (has('squat_lv')) results.push({ label: 'Estimated back squat 1RM (bar speed)', value: fmt(TEST.squat_lv, entries.squat_lv.value), note: 'Entered estimate.' });
      if (has('back_squat_1rm')) results.push({ label: 'Back squat 1RM', value: fmt(TEST.back_squat_1rm, entries.back_squat_1rm.value), note: progress(TEST.back_squat_1rm, entries.back_squat_1rm.value, history.back_squat_1rm ?? [])?.text ?? 'First test: your baseline.' });
      const best1rm = Math.max(has('back_squat_1rm') ? entries.back_squat_1rm.value : 0, lv ? lv.e1rm : has('squat_lv') ? entries.squat_lv.value : 0);
      if (best1rm > 0 && mass) {
        const rel = best1rm / mass, ph = strengthPhase(rel);
        refKeys.add('suchomel16');
        if (youth) {
          refKeys.add('keiner22');
          results.push({ label: 'Relative strength (squat ÷ body mass)', value: `${rel.toFixed(2)} × body mass`, note: `${ph.name}. Not rated for under-18s: technique and steady progress matter most while growing.` });
        } else {
          findings.push({
            key: 'relative_strength', label: 'Relative strength (squat ÷ body mass)', value: `${rel.toFixed(2)} × body mass (${ph.name.toLowerCase()})`,
            target: '≥ 2.0 × body mass (strength reserve)', basis: 'coaching', status: rel >= 2 ? 'good' : rel >= 0.5 ? 'fair' : 'work',
            why: ph.note, ref: 'suchomel16',
            strength: `Relative strength ${rel.toFixed(2)} × body mass: strong enough that power and speed are now the focus.`,
            improve: `Relative strength ${rel.toFixed(2)} × body mass: more strength should still carry over to speed and power.`,
            exercises: ['back_squat', 'split_squat'],
          });
        }
      } else if (best1rm > 0) limits.push('Add body mass to the session to work out relative strength.');
    }

    // Growth and body size.
    if (d.key === 'body') {
      for (const k of ['height_cm', 'body_mass_kg']) if (has(k)) {
        const t = TEST[k];
        const i = results.findIndex((r) => r.label === t.name);
        if (i >= 0) results.splice(i, 1);
        results.push({ label: t.name, value: fmt(t, entries[k].value), note: progress(t, entries[k].value, history[k] ?? [])?.text });
      }
      const i = results.findIndex((r) => r.label === TEST.sitting_height_cm.name);
      if (i >= 0) results.splice(i, 1);
      if (youth && ctx.sex && has('height_cm') && has('sitting_height_cm')) {
        const mo = maturityOffset(ctx.sex, ctx.age!, entries.height_cm.value, entries.sitting_height_cm.value);
        if (mo != null) {
          maturity = { offset: mo, status: maturityStatus(mo) };
          results.push({ label: 'Maturity offset', value: `${mo >= 0 ? '+' : '−'}${Math.abs(mo).toFixed(1)} years`, note: `${maturityStatus(mo)}. An estimate, about ±0.5 years at best.` });
          limits.push('Growth-spurt timing is a prediction, less accurate for early and late developers. Re-measure every 3–4 months.');
        }
      }
    }

    if (usedNorm && youth) {
      limits.push('Age-group norms compare you with others born in the same year. Early developers tend to look better and late developers worse than they will be, so progress against yourself matters most.');
      refKeys.add('cumming17');
    }
    if (findings.some((f) => f.basis === 'coaching')) limits.push('Ratings marked “ASPARC target” are coaching standards informed by the research cited, not population norms.');
    if (tests.some((t) => !normFor(t, ctx) && t.domain !== 'body' && t.domain !== 'strength'))
      limits.push(`Some ${d.name.toLowerCase()} tests have no published norm that matches your age, sex and the test method, so they are tracked against your own previous results only.`);

    const rated = findings.filter((f) => f.status !== 'na');
    const score = rated.length ? Math.round((rated.reduce((a, f) => a + POINTS[f.status], 0) / (rated.length * 2)) * 100) : null;
    if (score != null && d.key !== 'body') profile[d.key] = score;
    const pros = findings.filter((f) => f.status === 'good').map((f) => f.strength);
    const cons = findings.filter((f) => f.status === 'fair' || f.status === 'work').sort((a, b) => POINTS[a.status] - POINTS[b.status]).map((f) => f.improve);

    // Program: weakest findings' exercises first, then the domain's foundations.
    const want: string[] = [];
    for (const s of ['work', 'fair'] as const) for (const f of findings.filter((x) => x.status === s)) want.push(...f.exercises);
    const ids = [...new Set([...want, ...BASE_PROGRAM[d.key]])].filter((id) => EXERCISES[id]);
    const mob = ids.filter((id) => MOBILITY_IDS.has(id)), main = ids.filter((id) => !MOBILITY_IDS.has(id));
    const item = (id: string) => ({ id, ...EXERCISES[id] });
    const program: Week[] = d.key === 'body' ? [] : [
      { weeks: 'Weeks 1–2', focus: 'Technique and foundations: crisp, low-fatigue reps', items: [...mob, ...main.slice(0, 3)].map(item) },
      { weeks: 'Weeks 3–4', focus: 'Progress load, speed or volume when technique is clean; re-test in week 5', items: main.slice(0, 5).map(item) },
    ].filter((w) => w.items.length);
    for (const id of ids) if (EXERCISES[id].ref) refKeys.add(EXERCISES[id].ref!);
    for (const r of research) refKeys.add(r.ref);
    for (const f of findings) refKeys.add(f.ref);

    const first = findings[0] ?? null;
    const ht = first ? tests.find((t) => t.key === first.key) : tests[0];
    out.push({
      domain: d.key, name: d.name, results, findings, score, band: bandOf(score), pros, cons, research, program,
      headline_metric: ht ? { label: ht.short, value: Number(entries[ht.key].value.toFixed(ht.dp)), unit: ht.unit } : null,
      refs: [...refKeys].filter((k) => REF[k]).map((k) => ({ key: k, text: REF[k] })),
      limits: [...new Set([...limits, 'This is a fitness profile, not a medical assessment. See a physiotherapist or doctor for pain or injury.'])],
    });
  }
  return { domains: out, profile, maturity };
}

/** Domain scores for one athlete from their latest results (for squad views). */
export function profileOf(entries: Record<string, Entry>, ctx: Ctx) {
  return evaluate(entries, ctx).profile;
}
