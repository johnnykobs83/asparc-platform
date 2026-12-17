import type { Session } from '../auth/session';
import { db } from '../db';
import type { PerfCustomTest } from '../db/types';
import { HttpError } from '../http/respond';
import { buildCatalog, CustomTestInput, customKeys, keyFor, type Catalog } from './custom-defs';
import { TEST } from './catalog';

/** Built-in tests plus every test staff have built (archived ones too, so old results still read). */
export async function loadCatalog(): Promise<Catalog> {
  return buildCatalog(await db().list('perf_custom_tests', { orderBy: 'name', ascending: true, limit: 500 }));
}

async function resultsFor(row: PerfCustomTest) {
  const keys = new Set(customKeys(row));
  let n = 0;
  for (const k of keys) n += (await db().list('perf_results', { eq: { test_key: k }, limit: 1 })).length;
  return n;
}

export async function listCustomTests() {
  const rows = await db().list('perf_custom_tests', { orderBy: 'name', ascending: true, limit: 500 });
  const out = [];
  for (const r of rows) out.push({ ...r, in_use: (await resultsFor(r)) > 0 });
  return out;
}

async function getCustom(id: string) {
  const r = await db().get('perf_custom_tests', id);
  if (!r) throw new HttpError(404, 'Test not found');
  return r;
}

export async function createCustomTest(raw: unknown, session: Session) {
  const v = CustomTestInput.parse(raw);
  const taken = new Set([...Object.keys(TEST), ...(await db().list('perf_custom_tests', { limit: 500 })).map((r) => r.key)]);
  const key = keyFor(v.name, taken);
  return db().insert('perf_custom_tests', { ...v, key, status: v.status ?? 'active', created_by: session.email } as Partial<PerfCustomTest> as PerfCustomTest);
}

/**
 * Edits a test. Once results exist, the unit, the direction (higher/lower is
 * better) and left/right can't change: earlier results would be misread.
 */
export async function updateCustomTest(id: string, raw: unknown) {
  const row = await getCustom(id);
  const merged = { ...pick(row), ...(raw as object) };
  const v = CustomTestInput.parse(merged);
  if ((await resultsFor(row)) > 0) {
    const locked: [keyof typeof v, string][] = [['unit', 'unit'], ['higher', 'which direction is better'], ['bilateral', 'left/right setting']];
    for (const [k, label] of locked) if (v[k] !== row[k as keyof PerfCustomTest]) throw new HttpError(409, `Results already use this test, so its ${label} can’t change. Archive it and build a new test instead.`);
  }
  return (await db().update('perf_custom_tests', id, v as Partial<PerfCustomTest>))!;
}

/** Deletes a test nobody has results for; otherwise archive it so history stays readable. */
export async function deleteCustomTest(id: string) {
  const row = await getCustom(id);
  if ((await resultsFor(row)) > 0) throw new HttpError(409, 'Results already use this test. Archive it instead, so those results stay on athletes’ profiles.');
  const keys = new Set(customKeys(row));
  for (const s of await db().list('perf_sessions', { limit: 2000 })) {
    if (s.tests.some((k) => keys.has(k))) await db().update('perf_sessions', s.id, { tests: s.tests.filter((k) => !keys.has(k)) });
  }
  await db().remove('perf_custom_tests', id);
}

/** The editable fields of a stored test, in the shape CustomTestInput reads. */
function pick(r: PerfCustomTest) {
  const { name, short, domain, unit, higher, dp, min_value, max_value, trials, bilateral, noise, norms, protocol, why, exercises, status } = r;
  return { name, short, domain, unit, higher, dp, min_value, max_value, trials, bilateral, noise, norms, protocol, why, exercises, status };
}
