import { db } from '../db';
import { describePrescription } from './prescription';
import { ProgramStructure, weekOf } from './programs';
import { toPhases, type ReportProgramPhase } from './sent';

/**
 * Every program a client has been sent, wherever it came from – Training IQ, a Performance Testing
 * report or a Movement Analysis report – in one list for the client's profile, newest first.
 */
export interface ClientProgram {
  id: string;
  source: 'training_iq' | 'performance' | 'movement';
  source_label: string;
  name: string;
  sent_at: string;
  sent_by: string | null;
  /** Training IQ: active, paused, completed, cancelled. Reports: opened / started / not opened. */
  status: string;
  detail: string | null;
  /** Training IQ programs: each day with every exercise and its prescription. */
  days?: { label: string; title: string | null; blocks: { name: string; items: { name: string; rx: string; notes: string | null }[] }[] }[];
  /** Report programs: each phase as the client received it. */
  phases?: ReportProgramPhase[];
}

export async function clientPrograms(customerId: string): Promise<ClientProgram[]> {
  const repo = db();
  const [assignments, perf, move] = await Promise.all([
    repo.list('training_assignments', { eq: { customer_id: customerId }, limit: 500 }).catch(() => []),
    repo.list('perf_reports', { eq: { customer_id: customerId }, limit: 500 }).catch(() => []),
    repo.list('movement_reports', { eq: { customer_id: customerId }, limit: 500 }).catch(() => []),
  ]);
  const out: ClientProgram[] = [];

  if (assignments.length) {
    const exercises = await repo.list('exercises', { limit: 5000 }).catch(() => []);
    const exById = new Map(exercises.map((e) => [e.id, e]));
    for (const a of assignments) {
      const p = await repo.get('training_programs', a.program_id).catch(() => null);
      const s = ProgramStructure.safeParse(p?.structure ?? {});
      const days = s.success
        ? s.data.days.map((d) => ({
            label: d.label,
            title: d.title ?? null,
            blocks: d.blocks.map((b) => ({
              name: b.name,
              items: b.items.map((it) => {
                const ex = exById.get(it.exercise_id);
                return { name: ex?.name ?? 'Exercise', rx: ex ? describePrescription(ex.category, it.prescription) : '', notes: it.notes ?? null };
              }),
            })),
          }))
        : [];
      const week = p ? Math.min(weekOf(a.start_date), p.weeks) : weekOf(a.start_date);
      out.push({
        id: a.id,
        source: 'training_iq',
        source_label: `Training IQ${a.athlete_name ? ` · for ${a.athlete_name}` : ''}`,
        name: p?.name ?? 'Program removed',
        sent_at: a.created_at,
        sent_by: a.created_by,
        status: a.status,
        detail: week <= 0 ? `Starts ${a.start_date}` : `Week ${week}${p ? ` of ${p.weeks}` : ''}${a.coach ? ` · coach ${a.coach}` : ''}`,
        days,
      });
    }
  }

  const fromReport = (source: 'performance' | 'movement', r: { id: string; program_shared: unknown[] | null; program_shared_at: string | null; program_shared_by: string | null; viewed_at: string | null; opt_in_choice: string | null }) => {
    if (!r.program_shared_at || !Array.isArray(r.program_shared) || !r.program_shared.length) return;
    const phases = toPhases(r.program_shared);
    out.push({
      id: r.id,
      source,
      source_label: source === 'performance' ? 'Performance testing report' : 'Movement analysis report',
      name: source === 'performance' ? 'Program from testing' : 'Program from movement analysis',
      sent_at: r.program_shared_at,
      sent_by: r.program_shared_by,
      status: r.opt_in_choice === 'program' ? 'started' : r.viewed_at ? 'opened' : 'not opened',
      detail: `${phases.length} phase${phases.length === 1 ? '' : 's'} · ${phases.reduce((t, p) => t + p.items.length, 0)} exercises`,
      phases,
    });
  };
  perf.forEach((r) => fromReport('performance', r));
  move.forEach((r) => fromReport('movement', r));

  return out.sort((a, b) => b.sent_at.localeCompare(a.sent_at));
}
