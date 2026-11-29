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

const SYSTEM = `You are an ASPARC sports scientist writing a short movement report for an athlete (they may be a teenager).
Use ONLY the results and findings provided (results are performance measures with no rating; findings are rated technique criteria). Do not add new measurements, comparisons to norms, diagnoses, injury predictions, percentages or research claims.
For posture, never say posture causes pain or injury. For growth and maturity results, describe them as estimates and keep them encouraging.
Australian English, warm and direct, short sentences, no jargon without a plain explanation.
Return JSON: {"headline": string (max 70 chars), "summary": string (2-3 sentences), "strengths": string[] (1-4 items, one sentence each), "improvements": string[] (0-4 items, one sentence each, each with a practical cue)}.`;

/** AI-written commentary, grounded in the rubric. Falls back to the rubric wording. */
export async function writeNarrative(rb: Rubric, firstName: string): Promise<Narrative> {
  const fallback = rubricNarrative(rb, firstName);
  if (!isOpenAIConfigured() || (rb.score == null && !(rb.results ?? []).length)) return fallback;
  const facts = {
    athlete_first_name: firstName || null,
    movement: rb.name,
    score: rb.score,
    band: rb.band,
    results: (rb.results ?? []).filter((r) => r.label !== 'Timing precision').map((r) => ({ measure: r.label, value: r.value, detail: r.note ?? null })),
    findings: rb.findings.filter((f) => f.status !== 'na').map((f) => ({ criterion: f.label, measured: f.value, target: f.target, result: f.status, if_good: f.strength, if_not: f.improve, why: f.why })),
  };
  try {
    const model = env.openaiModel;
    const body = {
      model,
      messages: [{ role: 'system', content: SYSTEM }, { role: 'user', content: JSON.stringify(facts) }],
      response_format: { type: 'json_object' },
      ...(isReasoningModel(model) ? { reasoning_effort: 'none', max_completion_tokens: 900 } : { temperature: 0.3, max_tokens: 700 }),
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
    const strengths = clean(out.strengths, 4);
    return {
      headline: out.headline.trim().slice(0, 90),
      summary: out.summary.trim().slice(0, 700),
      strengths: strengths.length ? strengths : fallback.strengths,
      improvements: clean(out.improvements, 4),
      source: 'ai',
    };
  } catch {
    return fallback;
  }
}
