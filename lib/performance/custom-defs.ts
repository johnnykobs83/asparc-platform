import { z } from 'zod';
import type { PerfCustomTest } from '../db/types';
import { DOMAINS, EXERCISES, REFS, TESTS, type Centiles, type CutNorm, type DomainKey, type Norm, type PercentileNorm, type TestDef } from './catalog';

/**
 * Tests staff build in the dashboard. Pure (no server imports) so the admin
 * screen and the server read a custom test the same way.
 *
 * Integrity rules, so a home-made test can't pass itself off as research:
 *  - a benchmark marked "research" must name its source, and the source is
 *    shown wherever the rating is;
 *  - a benchmark without a source is an "ASPARC target", labelled as such;
 *  - with no benchmark, results are tracked against the athlete's own
 *    previous results, and a change counts only beyond the stated noise.
 */

const text = (max: number) => z.string().trim().max(max);
const optText = (max: number) => z.string().trim().max(max).nullable().optional().transform((v) => (v ? v : null));
const num = z.number().finite();
const age = z.number().int().min(4).max(90);

const CutInput = z.object({
  kind: z.literal('cut'),
  basis: z.enum(['research', 'coaching']),
  source: optText(400),
  population: optText(120),
  sex: z.enum(['any', 'M', 'F']).default('any'),
  min_age: age.nullable().optional(),
  max_age: age.nullable().optional(),
  good: num,
  fair: num,
});
const PercentileRow = z.object({ age, p10: num.nullable().optional(), p25: num.nullable().optional(), p50: num, p75: num.nullable().optional(), p90: num.nullable().optional() });
const PercentileInput = z.object({
  kind: z.literal('percentile'),
  basis: z.enum(['research', 'coaching']),
  source: optText(400),
  population: optText(120),
  sex: z.enum(['any', 'M', 'F']).default('any'),
  rows: z.array(PercentileRow).min(1).max(70),
});
export const NormInput = z.discriminatedUnion('kind', [CutInput, PercentileInput]);
export type NormIn = z.infer<typeof NormInput>;

const ProtocolInput = z.object({
  equipment: text(300).default(''), setup: text(600).default(''), procedure: text(1200).default(''),
  scoring: text(400).default(''), errors: text(400).default(''), safety: text(400).default(''),
}).partial();

export const CustomTestInput = z.object({
  name: z.string().trim().min(2, 'Name the test').max(80),
  short: z.string().trim().min(1, 'Add a short label for the results grid').max(16),
  domain: z.enum(DOMAINS.map((d) => d.key) as [DomainKey, ...DomainKey[]]),
  unit: z.string().trim().max(12),
  higher: z.boolean(),
  dp: z.number().int().min(0).max(3).default(1),
  min_value: num,
  max_value: num,
  trials: z.enum(['best', 'none']).default('best'),
  bilateral: z.boolean().default(false),
  noise: z.object({ type: z.enum(['abs', 'pct']), value: z.number().positive().max(1e6), source: optText(400) }),
  norms: z.array(NormInput).max(12).default([]),
  protocol: ProtocolInput.default({}),
  why: optText(400),
  exercises: z.array(z.string().refine((k) => !!EXERCISES[k], 'Unknown exercise')).max(8).default([]),
  status: z.enum(['active', 'archived']).optional(),
}).strict().superRefine((v, c) => {
  if (v.max_value <= v.min_value) c.addIssue({ code: 'custom', path: ['max_value'], message: 'The highest plausible value must be above the lowest' });
  const inRange = (x: number) => x >= v.min_value && x <= v.max_value;
  const better = (a: number, b: number) => (v.higher ? a >= b : a <= b);
  v.norms.forEach((n, i) => {
    const at = (f: string) => ['norms', i, f];
    if (n.basis === 'research' && !n.source) c.addIssue({ code: 'custom', path: at('source'), message: 'A research benchmark needs its source (author, year, journal)' });
    if (n.basis === 'research' && !n.population) c.addIssue({ code: 'custom', path: at('population'), message: 'Say who the research benchmark describes (e.g. “female netballers aged 15–17”)' });
    if (n.kind === 'cut') {
      if (!inRange(n.good) || !inRange(n.fair)) c.addIssue({ code: 'custom', path: at('good'), message: 'Benchmarks must sit inside the plausible range' });
      if (!better(n.good, n.fair)) c.addIssue({ code: 'custom', path: at('good'), message: v.higher ? '“Good” must be at least as high as “fair” (higher is better)' : '“Good” must be at most as high as “fair” (lower is better)' });
      if (n.min_age != null && n.max_age != null && n.min_age > n.max_age) c.addIssue({ code: 'custom', path: at('max_age'), message: 'The maximum age must be at least the minimum' });
    } else {
      const ages = new Set<number>();
      n.rows.forEach((r, j) => {
        if (ages.has(r.age)) c.addIssue({ code: 'custom', path: ['norms', i, 'rows', j, 'age'], message: `Age ${r.age} is listed twice` });
        ages.add(r.age);
        const vals = ([10, 25, 50, 75, 90] as const).map((p) => r[`p${p}`]).filter((x): x is number => x != null);
        if (vals.length < 2) c.addIssue({ code: 'custom', path: ['norms', i, 'rows', j, 'p50'], message: `Age ${r.age}: give the 50th and at least one other percentile` });
        if (vals.some((x) => !inRange(x))) c.addIssue({ code: 'custom', path: ['norms', i, 'rows', j, 'p50'], message: `Age ${r.age}: percentiles must sit inside the plausible range` });
        for (let k = 1; k < vals.length; k++) if (!better(vals[k], vals[k - 1])) {
          c.addIssue({ code: 'custom', path: ['norms', i, 'rows', j, 'p50'], message: `Age ${r.age}: higher percentiles must be ${v.higher ? 'bigger' : 'smaller'} numbers (${v.higher ? 'higher' : 'lower'} is better)` });
          break;
        }
      });
    }
  });
});
export type CustomTestIn = z.infer<typeof CustomTestInput>;

/** test_key values a custom test writes results under. */
export const customKeys = (t: Pick<PerfCustomTest, 'key' | 'bilateral'>) => (t.bilateral ? [`${t.key}_left`, `${t.key}_right`] : [t.key]);

const fmtNum = (x: number, dp: number) => x.toFixed(dp);
const sexWord = (s: 'any' | 'M' | 'F') => (s === 'M' ? 'male' : s === 'F' ? 'female' : '');

/** Reference text for each custom norm and noise, keyed like built-in REFS. */
export function customRefs(row: PerfCustomTest): Record<string, string> {
  const out: Record<string, string> = {};
  (row.norms as NormIn[]).forEach((n, i) => {
    out[`custom:${row.key}:${i}`] = n.source ?? 'ASPARC coaching standard, set in the ASPARC dashboard.';
  });
  const noise = row.noise as { source?: string | null };
  out[`custom:${row.key}:noise`] = noise.source ?? 'ASPARC standard for the smallest real change, set in the ASPARC dashboard.';
  return out;
}

/** The TestDef(s) a custom test becomes (two for a left/right test). */
export function toDefs(row: PerfCustomTest): TestDef[] {
  const unitText = (x: number) => `${fmtNum(x, row.dp)}${row.unit ? (row.unit === '°' ? '°' : ` ${row.unit}`) : ''}`;
  const norms: Norm[] = (row.norms as NormIn[]).map((n, i): Norm => {
    const ref = `custom:${row.key}:${i}`;
    const who = n.sex !== 'any' ? ` for ${sexWord(n.sex)} athletes` : '';
    const population = n.population ?? (n.basis === 'research' ? 'the cited population' : n.kind === 'percentile' ? `ASPARC’s own reference data${who}` : `ASPARC’s target${who}`);
    if (n.kind === 'cut') {
      const target = row.higher
        ? `≥ ${unitText(n.good)} good · ${unitText(n.fair)}–${unitText(n.good)} fair`
        : `≤ ${unitText(n.good)} good · ${unitText(n.good)}–${unitText(n.fair)} fair`;
      const cut: CutNorm = { kind: 'cut', ref, basis: n.basis, population, sex: n.sex, good: n.good, fair: n.fair, target };
      if (n.min_age != null) cut.minAge = n.min_age;
      if (n.max_age != null) cut.maxAge = n.max_age;
      return cut;
    }
    const byAge: Record<number, Centiles> = {};
    for (const r of n.rows) {
      const c: Centiles = {};
      for (const p of [10, 25, 50, 75, 90] as const) { const x = r[`p${p}`]; if (x != null) c[p] = x; }
      byAge[r.age] = c;
    }
    const pn: PercentileNorm = { kind: 'percentile', ref, population, sex: n.sex, byAge, basis: n.basis };
    return pn;
  });
  const noise = row.noise as { type: 'abs' | 'pct'; value: number; source?: string | null };
  const p = row.protocol as Partial<TestDef['protocol']>;
  const base: TestDef = {
    key: row.key, name: row.name, short: row.short, domain: row.domain, unit: row.unit, higher: row.higher, side: null,
    dp: row.dp, min: row.min_value, max: row.max_value, trials: row.trials,
    noise: { ...(noise.type === 'pct' ? { pct: noise.value } : { abs: noise.value }), basis: noise.source ? 'research' : 'coaching', ref: `custom:${row.key}:noise` },
    norms,
    protocol: { equipment: p.equipment || '—', setup: p.setup || '—', procedure: p.procedure || '—', scoring: p.scoring || '—', errors: p.errors || '—', safety: p.safety || '—' },
    why: row.why || `A test your ASPARC coach added to measure ${DOMAINS.find((d) => d.key === row.domain)?.name.toLowerCase() ?? 'performance'}.`,
    exercises: (row.exercises ?? []).filter((e) => EXERCISES[e]),
    hidden: row.status === 'archived',
    custom: true,
  };
  if (!row.bilateral) return [base];
  const [l, r] = customKeys(row);
  return [
    { ...base, key: l, name: `${row.name} (left)`, short: `${row.short} L`.slice(0, 18), side: 'left', pair: r },
    { ...base, key: r, name: `${row.name} (right)`, short: `${row.short} R`.slice(0, 18), side: 'right', pair: l },
  ];
}

export interface Catalog {
  tests: TestDef[];
  test: Record<string, TestDef>;
  refs: Record<string, string>;
}

/** Built-in tests plus the dashboard's own. */
export function buildCatalog(custom: PerfCustomTest[]): Catalog {
  const extra = custom.flatMap(toDefs);
  const tests = [...TESTS, ...extra];
  const refs: Record<string, string> = { ...REFS };
  for (const c of custom) Object.assign(refs, customRefs(c));
  return { tests, test: Object.fromEntries(tests.map((t) => [t.key, t])), refs };
}

/** Lowercase key from a test name: "Hop test 6 m" → "x_hop_test_6_m". */
export function keyFor(name: string, taken: Set<string>) {
  const slug = name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 24) || 'test';
  let key = `x_${slug.length >= 2 ? slug : `${slug}_t`}`, n = 2;
  while (taken.has(key)) key = `x_${slug.slice(0, 21)}_${n++}`;
  return key;
}
