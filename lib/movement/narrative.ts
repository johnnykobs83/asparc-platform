import { env } from '../config/env';
import { isOpenAIConfigured, isReasoningModel } from '../ai/openai';
import { fetchWithTimeout } from '../integrations/log';
import type { Rubric } from './rubric';

export interface Narrative {
  headline: string;
  summary: string;
  strengths: string[];
  improvements: string[];
  source: 'ai' | 'rubric';
}

/** Plain-language fallback built straight from the rubric (used when AI is off or fails). */
export function rubricNarrative(rb: Rubric, firstName: string): Narrative {
  const who = firstName || 'You';
  const hm = rb.headline_metric;
  const headline = rb.score == null ? (hm ? `${rb.name}: ${hm.label.toLowerCase()} ${hm.value}${hm.unit ? ' ' + hm.unit : ''}` : `${rb.name}: movement review`) : `${rb.name}: ${rb.band} (${rb.score}/100)`;
  const top = rb.cons[0];
  const summary =
    rb.score == null
      ? hm
        ? `${who === 'You' ? 'Your' : `${who}'s`} ${hm.label.toLowerCase()} was ${hm.value}${hm.unit ? ' ' + hm.unit : ''}. Your results are below; we track them against your next test.`
        : `${who === 'You' ? 'Your' : `${who}'s`} movement was measured, but this view doesn't have a rating yet. The angles and video are below.`
      : `${rb.pros.length ? `${who === 'You' ? 'You' : who} showed ${rb.pros.length} clear strength${rb.pros.length > 1 ? 's' : ''}. ` : ''}${top ? `The main thing to work on: ${top.charAt(0).toLowerCase()}${top.slice(1)}` : 'No major issues showed up in this movement.'}`;
  return { headline, summary, strengths: rb.pros.slice(0, 4), improvements: rb.cons.slice(0, 4), source: 'rubric' };
}

const RULES = `Use ONLY the results and findings provided (results are performance measures with no rating; findings are rated technique criteria). Do not add new measurements, comparisons to norms, diagnoses, injury predictions, percentages or research claims.
For posture, never say posture causes pain or injury. For growth and maturity results, describe them as estimates and keep them encouraging.
Do not mention a training program; the coach shares that separately.
Australian English, warm and direct, short sentences, no jargon without a plain explanation.`;
const SYSTEM = `You are an ASPARC sports scientist writing a short movement report for an athlete (they may be a teenager).
${RULES}
Return JSON: {"headline": string (max 70 chars), "summary": string (2-3 sentences), "strengths": string[] (1-4 items, one sentence each), "improvements": string[] (0-4 items, one sentence each, each with a practical cue)}.`;
const SYSTEM_MULTI = `You are an ASPARC sports scientist writing the overview of a testing session with several tests for one athlete (they may be a teenager).
${RULES}
Draw the tests together: what stands out overall, the biggest strengths and the few most important things to work on.
Return JSON: {"headline": string (max 70 chars), "summary": string (2-4 sentences), "strengths": string[] (1-5 items, one sentence each, say which test), "improvements": string[] (0-5 items, one sentence each with a practical cue, say which test)}.`;

const factsOf = (rb: Rubric) => ({
  test: rb.name,
  score: rb.score,
  band: rb.band,
  results: (rb.results ?? []).filter((r) => r.label !== 'Timing precision').map((r) => ({ measure: r.label, value: r.value, detail: r.note ?? null })),
  findings: rb.findings.filter((f) => f.status !== 'na').map((f) => ({ criterion: f.label, measured: f.value, target: f.target, result: f.status, if_good: f.strength, if_not: f.improve, why: f.why })),
});
const hasContent = (rb: Rubric) => rb.score != null || (rb.results ?? []).length > 0;

export async function askAI(system: string, facts: unknown, fallback: Narrative, maxItems: number): Promise<Narrative> {
  try {
    const model = env.openaiModel;
    const body = {
      model,
      messages: [{ role: 'system', content: system }, { role: 'user', content: JSON.stringify(facts) }],
      response_format: { type: 'json_object' },
      ...(isReasoningModel(model) ? { reasoning_effort: 'none', max_completion_tokens: 1200 } : { temperature: 0.3, max_tokens: 900 }),
    };
    const res = await fetchWithTimeout('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      timeoutMs: 25_000,
      headers: { Authorization: `Bearer ${env.openaiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!res.ok) return fallback;
    const json = (await res.json()) as { choices?: { message?: { content?: string } }[] };
    const out = JSON.parse(json.choices?.[0]?.message?.content ?? '{}') as Partial<Narrative>;
    const clean = (a: unknown, n: number) => (Array.isArray(a) ? a.filter((x): x is string => typeof x === 'string' && x.trim().length > 0).map((x) => x.trim().slice(0, 300)).slice(0, n) : []);
    if (typeof out.headline !== 'string' || typeof out.summary !== 'string') return fallback;
    const strengths = clean(out.strengths, maxItems);
    return {
      headline: out.headline.trim().slice(0, 90),
      summary: out.summary.trim().slice(0, 900),
      strengths: strengths.length ? strengths : fallback.strengths,
      improvements: clean(out.improvements, maxItems),
      source: 'ai',
    };
  } catch {
    return fallback;
  }
}

/** AI-written commentary for one test, grounded in the rubric. Falls back to the rubric wording. */
export async function writeNarrative(rb: Rubric, firstName: string): Promise<Narrative> {
  const fallback = rubricNarrative(rb, firstName);
  if (!isOpenAIConfigured() || !hasContent(rb)) return fallback;
  const { test, ...rest } = factsOf(rb);
  return askAI(SYSTEM, { athlete_first_name: firstName || null, movement: test, ...rest }, fallback, 4);
}

const metricText = (rb: Rubric) => (rb.headline_metric ? `${rb.headline_metric.label.toLowerCase()} ${rb.headline_metric.value}${rb.headline_metric.unit ? ' ' + rb.headline_metric.unit : ''}` : null);

/** Overview of a testing session built straight from the rubrics (used when AI is off or fails). */
export function sessionNarrative(rbs: Rubric[], firstName: string): Narrative {
  if (rbs.length === 1) return rubricNarrative(rbs[0], firstName);
  const who = firstName || 'You';
  const parts = rbs.map((rb) => `${rb.name}: ${[rb.score != null ? `${rb.score}/100 (${rb.band})` : null, metricText(rb)].filter(Boolean).join(', ') || 'measured'}`);
  const take = (k: 'pros' | 'cons', n: number) => {
    const out: string[] = [];
    for (let i = 0; out.length < n && i < 6; i++) for (const rb of rbs) if (rb[k][i] && out.length < n) out.push(`${rb.name}: ${rb[k][i]}`);
    return out;
  };
  return {
    headline: `${who === 'You' ? 'Your' : `${who}'s`} testing session: ${rbs.length} tests`,
    summary: `${parts.join('. ')}.`,
    strengths: take('pros', 5),
    improvements: take('cons', 5),
    source: 'rubric',
  };
}

/** AI overview of the whole testing session, grounded in every test's rubric. */
export async function writeSessionNarrative(rbs: Rubric[], firstName: string): Promise<Narrative> {
  if (rbs.length === 1) return writeNarrative(rbs[0], firstName);
  const fallback = sessionNarrative(rbs, firstName);
  if (!isOpenAIConfigured() || !rbs.some(hasContent)) return fallback;
  return askAI(SYSTEM_MULTI, { athlete_first_name: firstName || null, tests: rbs.map(factsOf) }, fallback, 5);
}
