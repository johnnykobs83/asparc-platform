import { z } from 'zod';
import { ACADEMY_GROUPS } from '../academy/config';
import { can } from '../auth/rbac';
import type { Session } from '../auth/session';
import { db } from '../db';
import type { TrainingAssignment, TrainingGroup } from '../db/types';
import { HttpError } from '../http/respond';
import { melbourneDate } from '../time/melbourne';
import { currentNutrition, listMeasurements, phaseFor, ProgramStructure, weekOf } from './programs';

/**
 * Coach view of who is on which program (Training IQ), training groups, and the
 * per-client details: nutrition targets, measurements and logged training.
 * Measurements and nutrition are health information: owners/managers ('clients:health')
 * or the client's own coach on that assignment.
 */

export const isCoachOf = (s: Pick<Session, 'email' | 'role'>, a: Pick<TrainingAssignment, 'coach'>) => !!a.coach && a.coach.toLowerCase() === s.email.toLowerCase();
export const canSeeHealth = (s: Pick<Session, 'email' | 'role'>, a: Pick<TrainingAssignment, 'coach'>) => can(s.role, 'clients:health') || isCoachOf(s, a);
/** Nutrition targets: an owner/manager, or the client's own coach. */
export const canSetNutrition = (s: Pick<Session, 'email' | 'role'>, a: Pick<TrainingAssignment, 'coach'>) => can(s.role, 'training:manage') || isCoachOf(s, a);

export async function listAssignments() {
  const repo = db();
  const [assignments, programs, logs] = await Promise.all([repo.list('training_assignments', { limit: 2000 }), repo.list('training_programs', { eq: { is_template: false }, limit: 2000 }), repo.list('workout_logs', { limit: 5000 })]);
  const progById = new Map(programs.map((p) => [p.id, p]));
  const out = [];
  for (const a of assignments) {
    const c = await repo.get('customers', a.customer_id).catch(() => null);
    const p = progById.get(a.program_id);
    const mine = logs.filter((l) => l.assignment_id === a.id);
    const last = mine.map((l) => l.performed_on).sort().pop() ?? null;
    const week = weekOf(a.start_date);
    out.push({
      ...a,
      client_name: a.athlete_name ? `${a.athlete_name} (${c?.full_name ?? 'parent'})` : (c?.full_name ?? 'Unknown client'),
      client_email: c?.email ?? null,
      program_name: p?.name ?? 'Program removed',
      weeks: p?.weeks ?? null,
      week: p ? Math.min(week, p.weeks) : week,
      sessions_logged: mine.length,
      last_logged: last,
    });
  }
  return out.sort((x, y) => (x.status === 'active' ? 0 : 1) - (y.status === 'active' ? 0 : 1) || x.client_name.localeCompare(y.client_name));
}

export async function assignmentDetail(id: string, s: Session) {
  const repo = db();
  const a = await repo.get('training_assignments', id).catch(() => null);
  if (!a) throw new HttpError(404, 'Assignment not found');
  const [program, customer] = await Promise.all([repo.get('training_programs', a.program_id), repo.get('customers', a.customer_id)]);
  const structure = ProgramStructure.parse(program?.structure ?? {});
  const week = weekOf(a.start_date);
  const health = canSeeHealth(s, a);
  const logs = (await repo.list('workout_logs', { eq: { customer_id: a.customer_id }, limit: 1000 })).filter((l) => l.assignment_id === a.id).sort((x, y) => y.performed_on.localeCompare(x.performed_on));
  const activities = (await repo.list('activity_logs', { eq: { customer_id: a.customer_id }, limit: 1000 })).sort((x, y) => y.performed_on.localeCompare(x.performed_on)).slice(0, 200);
  const member = (await repo.list('members', { limit: 2000 })).find((m) => m.customer_id === a.customer_id) ?? null;
  return {
    assignment: a,
    program,
    customer: customer ? { id: customer.id, full_name: customer.full_name, email: customer.email, phone: customer.phone } : null,
    member: member ? { id: member.id, email: member.email, active: member.active, access_training: !!member.access_training, password_set: !!member.password_set_at } : null,
    week,
    phase: phaseFor(structure, week),
    logs,
    activities,
    health_visible: health,
    nutrition: health ? await currentNutrition(a.customer_id) : null,
    nutrition_history: health ? (await repo.list('nutrition_targets', { eq: { customer_id: a.customer_id }, limit: 200 })).sort((x, y) => y.effective_from.localeCompare(x.effective_from)) : [],
    measurements: health ? await listMeasurements(a.customer_id) : [],
    can_set_nutrition: canSetNutrition(s, a),
  };
}

export const AssignmentPatch = z.object({
  status: z.enum(['active', 'paused', 'completed', 'cancelled']).optional(),
  start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  coach: z.string().trim().max(200).nullable().optional(),
});

export async function updateAssignment(id: string, raw: unknown) {
  const v = AssignmentPatch.parse(raw);
  const a = await db().get('training_assignments', id).catch(() => null);
  if (!a) throw new HttpError(404, 'Assignment not found');
  return (await db().update('training_assignments', id, v as Partial<TrainingAssignment>))!;
}

/* ------------------------------------------------------------------ assigning: who can be chosen */

export async function assignTargets() {
  const repo = db();
  const [customers, teams, groups, athletes, enrolments] = await Promise.all([
    repo.list('customers', { limit: 5000 }),
    repo.list('perf_teams', { limit: 500 }).catch(() => []),
    repo.list('training_groups', { limit: 500 }),
    repo.list('perf_athletes', { limit: 5000 }).catch(() => []),
    repo.list('academy_enrolments', { limit: 5000 }).catch(() => []),
  ]);
  const active = (e: { status: string }) => e.status === 'confirmed' || e.status === 'awaiting_payment';
  return {
    clients: customers.map((c) => ({ id: c.id, name: c.full_name, email: c.email })).sort((a, b) => a.name.localeCompare(b.name)),
    academy_groups: ACADEMY_GROUPS.map((g) => ({ ref: g.key, name: `${g.name} (${g.ages})`, count: enrolments.filter((e) => e.group_key === g.key && active(e)).length })),
    perf_teams: teams.map((t) => ({ ref: t.id, name: t.name, count: athletes.filter((a) => a.team_id === t.id && a.status !== 'inactive').length })),
    training_groups: groups.filter((g) => !g.archived).map((g) => ({ ref: g.id, name: g.name, count: g.customer_ids.length })),
  };
}

/* ------------------------------------------------------------------ training groups */

export const GroupInput = z.object({
  name: z.string().trim().min(2, 'Name the group').max(120),
  description: z.string().trim().max(500).nullable().optional(),
  customer_ids: z.array(z.string().uuid()).max(500).default([]),
  archived: z.boolean().optional(),
});

export async function listGroups() {
  return (await db().list('training_groups', { limit: 500 })).filter((g) => !g.archived).sort((a, b) => a.name.localeCompare(b.name));
}

export async function saveGroup(id: string | null, raw: unknown, actor: string): Promise<TrainingGroup> {
  const v = id ? GroupInput.partial().parse(raw) : GroupInput.parse(raw);
  const repo = db();
  for (const c of v.customer_ids ?? []) if (!(await repo.get('customers', c).catch(() => null))) throw new HttpError(422, 'One of those clients no longer exists.');
  const ids = v.customer_ids ? [...new Set(v.customer_ids)] : undefined;
  if (!id) return repo.insert('training_groups', { name: v.name!, description: v.description || null, customer_ids: ids ?? [], archived: false, created_by: actor.slice(0, 200) } as Partial<TrainingGroup> as TrainingGroup);
  if (!(await repo.get('training_groups', id).catch(() => null))) throw new HttpError(404, 'Group not found');
  const patch: Partial<TrainingGroup> = {};
  if (v.name !== undefined) patch.name = v.name;
  if (v.description !== undefined) patch.description = v.description || null;
  if (ids) patch.customer_ids = ids;
  if (v.archived !== undefined) patch.archived = v.archived;
  return (await repo.update('training_groups', id, patch))!;
}

export const today = () => melbourneDate();
