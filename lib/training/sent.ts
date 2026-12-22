import { db } from '../db';

/**
 * Programs sent from Performance Testing and Movement Analysis reports (the "program" on the report),
 * so Training IQ → Clients & progress shows everything a client has been sent, wherever it came from.
 */
export interface ReportProgramItem { name: string; dose?: string; cue?: string }
export interface ReportProgramPhase { weeks?: string; focus?: string; items: ReportProgramItem[] }
export interface ReportProgram {
  id: string;
  source: 'performance' | 'movement';
  source_label: string;
  client_name: string;
  customer_id: string | null;
  shared_at: string;
  shared_by: string | null;
  emailed_at: string | null;
  viewed_at: string | null;
  started: boolean;
  phases: ReportProgramPhase[];
}

const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : undefined);

export function toPhases(raw: unknown): ReportProgramPhase[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((p): p is Record<string, unknown> => !!p && typeof p === 'object')
    .map((p) => ({
      weeks: str(p.weeks),
      focus: str(p.focus),
      items: (Array.isArray(p.items) ? p.items : [])
        .filter((i): i is Record<string, unknown> => !!i && typeof i === 'object' && !!str(i.name))
        .map((i) => ({ name: str(i.name)!, dose: str(i.dose), cue: str(i.cue) })),
    }));
}

export async function listReportPrograms(): Promise<ReportProgram[]> {
  const repo = db();
  const [perf, move, sessions] = await Promise.all([
    repo.list('perf_reports', { limit: 2000 }).catch(() => []),
    repo.list('movement_reports', { limit: 2000 }).catch(() => []),
    repo.list('perf_sessions', { limit: 2000 }).catch(() => []),
  ]);
  const sessionName = new Map(sessions.map((s) => [s.id, s.name]));
  const out: ReportProgram[] = [];
  for (const r of perf) {
    if (!r.program_shared_at || !Array.isArray(r.program_shared) || !r.program_shared.length) continue;
    out.push({
      id: r.id, source: 'performance', source_label: `Performance testing${sessionName.get(r.session_id) ? ` · ${sessionName.get(r.session_id)}` : ''}`,
      client_name: r.athlete_name ?? 'Athlete', customer_id: r.customer_id, shared_at: r.program_shared_at, shared_by: r.program_shared_by,
      emailed_at: r.emailed_at ?? null, viewed_at: r.viewed_at ?? null, started: r.opt_in_choice === 'program', phases: toPhases(r.program_shared),
    });
  }
  for (const r of move) {
    if (!r.program_shared_at || !Array.isArray(r.program_shared) || !r.program_shared.length) continue;
    out.push({
      id: r.id, source: 'movement', source_label: 'Movement analysis',
      client_name: r.athlete_name ?? 'Athlete', customer_id: r.customer_id, shared_at: r.program_shared_at, shared_by: r.program_shared_by,
      emailed_at: r.emailed_at ?? null, viewed_at: r.viewed_at ?? null, started: r.opt_in_choice === 'program', phases: toPhases(r.program_shared),
    });
  }
  return out.sort((a, b) => b.shared_at.localeCompare(a.shared_at));
}
