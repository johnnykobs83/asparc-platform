import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { POST as assignPOST } from '../app/api/admin/training/assign/route';
import { POST as measPOST } from '../app/api/admin/training/assignments/[id]/measurements/route';
import { POST as nutPOST } from '../app/api/admin/training/assignments/[id]/nutrition/route';
import { GET as detailGET } from '../app/api/admin/training/assignments/[id]/route';
import { GET as assignmentsGET } from '../app/api/admin/training/assignments/route';
import { POST as groupPOST } from '../app/api/admin/training/groups/route';
import { PATCH as progPATCH } from '../app/api/admin/training/programs/[id]/route';
import { GET as progGET } from '../app/api/admin/training/programs/route';
import { POST as sessPOST } from '../app/api/admin/training/sessions/route';
import { GET as targetsGET } from '../app/api/admin/training/targets/route';
import { db } from '../lib/db';
import type { AcademyEnrolment, Customer } from '../lib/db/types';
import { listExercises } from '../lib/training/library';
import type { Prescription } from '../lib/training/prescription';
import { phaseFor, weekOf, type ProgramStructure } from '../lib/training/programs';
import { addDays, melbourneDate } from '../lib/time/melbourne';
import { adminCookie, ctx, freshDb, req } from './helpers';

type Program = { id: string; name: string; weeks: number; is_template: boolean; template_id: string | null; structure: ProgramStructure; goals: string[] };
const PROJECT = 'PROJECT 43 → 44: MUSCULAR TRANSFORMATION';
const programs = async () => ((await (await progGET(req('/api/admin/training/programs', { cookie: await adminCookie('staff') }))).json()) as { programs: Program[] }).programs;
const customer = (name: string, email: string) => db().insert('customers', { full_name: name, email, phone: null, preferred_contact: 'email', consent_contact: true, source: 'other' } as Partial<Customer> as Customer);
const assign = async (body: unknown, role: 'owner' | 'manager' | 'staff' = 'staff') => assignPOST(req('/api/admin/training/assign', { body, cookie: await adminCookie(role) }));
const TODAY = melbourneDate();

describe('Training IQ – programs and assigning', () => {
  beforeEach(() => freshDb());

  it('preloads PROJECT 43 → 44 exactly as written, with no weights set', async () => {
    const p = (await programs()).find((x) => x.name === PROJECT)!;
    assert.ok(p, 'template exists');
    assert.equal(p.weeks, 52);
    assert.equal(p.goals.length, 6);
    const s = p.structure;
    assert.deepEqual(s.days.map((d) => `${d.label}: ${d.title}`), ['Monday: Chest + Biceps', 'Tuesday: Lats + Shoulders', 'Wednesday: Legs + Core', 'Thursday: Chest + Shoulders', 'Friday: Back + Biceps + Triceps']);
    const lib = new Map((await listExercises()).map((e) => [e.id, e]));
    const monday = s.days[0].blocks.flatMap((b) => b.items.map((i) => `${lib.get(i.exercise_id)!.name} ${(i.prescription as Prescription).sets}×${(i.prescription as Prescription).reps}`));
    assert.deepEqual(monday, ['Incline dumbbell press 3×6–10', 'Flat barbell bench press 3×6–10', 'Machine chest press 2×10–12', 'Cable chest fly 2×12–15', 'EZ-bar curl 3×8–12', 'Incline dumbbell curl 3×10–12', 'Cable biceps curl 2×12–15']);
    assert.equal(s.days[4].blocks.flatMap((b) => b.items).length, 8, 'Friday has 8 exercises');
    const plank = s.days[2].blocks[1].items[1].prescription as Prescription;
    assert.equal(plank.duration_s, '30–60');
    assert.ok(s.days.every((d) => d.blocks.every((b) => b.items.every((i) => !(i.prescription as Prescription).weight_kg))), 'no weights assigned');
    assert.deepEqual(s.phases.map((ph) => [ph.from_week, ph.to_week, ph.rir]), [[1, 2, '3'], [3, 4, '2'], [5, null, '1–3']]);
    assert.deepEqual(s.activities.map((a) => a.label), ['Daily steps', 'Incline treadmill', 'Rowing', 'Mobility']);
    assert.equal((await programs()).filter((x) => x.name === PROJECT).length, 1, 'added once');
  });

  it('assigns a copy to one client with their profile, nutrition and only the measurements given', async () => {
    const johnny = await customer('John Kobiela', 'kobiela.john@gmail.com');
    const template = (await programs()).find((x) => x.name === PROJECT)!;
    const r = await assign({
      program_id: template.id,
      target: { kind: 'client', customer_id: johnny.id },
      start_date: TODAY,
      profile: { age: 43, height_cm: 188, start_weight_kg: 112, days_per_week: 5, facility: 'Full commercial gym', experience: 'Returning to consistent training', objective: 'Build muscle while reducing body fat' },
      nutrition: { calories: 2700, protein_g: 200, carbs_g: 295, fat_g: 80 },
      measurements: { weight_kg: 112, height_cm: 188 },
    });
    assert.equal(r.status, 201);
    const { program, assignments } = (await r.json()) as { program: Program; assignments: { id: string; coach: string }[] };
    assert.equal(program.is_template, false);
    assert.equal(program.template_id, template.id);
    assert.equal(assignments[0].coach, 'staff@asparc.test');

    const m = (await db().list('body_measurements'))[0];
    assert.equal(m.weight_kg, 112);
    assert.equal(m.height_cm, 188);
    assert.equal(m.chest_cm, null, 'missing measurements are not invented');
    const n = (await db().list('nutrition_targets'))[0];
    assert.deepEqual([n.calories, n.protein_g, n.carbs_g, n.fat_g], [2700, 200, 295, 80]);

    // Changing the client's copy leaves the template alone.
    const s = structuredClone(program.structure);
    s.days[0].title = 'Chest + Biceps (heavy)';
    assert.equal((await progPATCH(req(`/api/admin/training/programs/${program.id}`, { method: 'PATCH', body: { structure: s }, cookie: await adminCookie('staff') }), ctx(program.id))).status, 200);
    assert.equal((await programs()).find((x) => x.id === template.id)!.structure.days[0].title, 'Chest + Biceps');

    const detail = (await (await detailGET(req(`/api/admin/training/assignments/${assignments[0].id}`, { cookie: await adminCookie('staff') }), ctx(assignments[0].id))).json()) as { week: number; phase: { label: string }; nutrition: { calories: number }; measurements: unknown[]; health_visible: boolean };
    assert.equal(detail.week, 1);
    assert.equal(detail.phase.label, 'Weeks 1–2: re-establish');
    assert.equal(detail.health_visible, true, 'the coach sees health details');
    assert.equal(detail.nutrition.calories, 2700);

    const list = (await (await assignmentsGET(req('/api/admin/training/assignments', { cookie: await adminCookie('staff') }))).json()) as { assignments: { client_name: string; program_name: string; week: number }[] };
    assert.deepEqual([list.assignments[0].client_name, list.assignments[0].program_name, list.assignments[0].week], ['John Kobiela', PROJECT, 1]);
  });

  it('keeps nutrition and measurements to the client’s coach and owners/managers', async () => {
    const c = await customer('Sam Client', 'sam@example.com');
    const template = (await programs())[0];
    const { assignments } = (await (await assign({ program_id: template.id, target: { kind: 'client', customer_id: c.id }, start_date: TODAY, coach: 'someone.else@asparc.test' }, 'owner')).json()) as { assignments: { id: string }[] };
    const id = assignments[0].id;
    const nut = { effective_from: TODAY, calories: 2500 };
    assert.equal((await nutPOST(req(`/api/admin/training/assignments/${id}/nutrition`, { body: nut, cookie: await adminCookie('staff') }), ctx(id))).status, 403);
    assert.equal((await nutPOST(req(`/api/admin/training/assignments/${id}/nutrition`, { body: nut, cookie: await adminCookie('manager') }), ctx(id))).status, 201);
    assert.equal((await measPOST(req(`/api/admin/training/assignments/${id}/measurements`, { body: { measured_on: TODAY, waist_cm: 100 }, cookie: await adminCookie('staff') }), ctx(id))).status, 403);
    assert.equal((await measPOST(req(`/api/admin/training/assignments/${id}/measurements`, { body: { measured_on: TODAY }, cookie: await adminCookie('owner') }), ctx(id))).status, 422, 'at least one value');
    const d = (await (await detailGET(req(`/api/admin/training/assignments/${id}`, { cookie: await adminCookie('staff') }), ctx(id))).json()) as { health_visible: boolean; measurements: unknown[]; nutrition: unknown };
    assert.equal(d.health_visible, false);
    assert.equal(d.nutrition, null);
  });

  it('assigns to Academy groups, Performance Testing teams and training groups – one shared copy', async () => {
    const parent = await customer('Pat Parent', 'pat@example.com');
    const other = await customer('Lee Parent', 'lee@example.com');
    for (const [c, name, status] of [[parent, 'Alex', 'confirmed'], [other, 'Jo', 'awaiting_payment'], [other, 'Gone', 'cancelled']] as const)
      await db().insert('academy_enrolments', { customer_id: c.id, athlete_name: name, athlete_dob: '2016-01-01', group_key: 'foundation', package: 'term_1x', status, guardian_consent: true } as Partial<AcademyEnrolment> as AcademyEnrolment);
    const template = (await programs())[0];
    const ac = (await (await assign({ program_id: template.id, target: { kind: 'group', group_kind: 'academy', group_ref: 'foundation' }, start_date: TODAY })).json()) as { program: Program; assignments: { athlete_name: string; program_id: string }[] };
    assert.deepEqual(ac.assignments.map((a) => a.athlete_name).sort(), ['Alex', 'Jo']);
    assert.ok(ac.assignments.every((a) => a.program_id === ac.program.id), 'the group shares one copy');

    const team = await db().insert('perf_teams', { name: 'U16 Boys' } as never);
    await db().insert('perf_athletes', { customer_id: parent.id, team_id: (team as { id: string }).id } as never);
    const pt = (await (await assign({ program_id: template.id, target: { kind: 'group', group_kind: 'perf_team', group_ref: (team as { id: string }).id }, start_date: TODAY })).json()) as { assignments: unknown[] };
    assert.equal(pt.assignments.length, 1);

    const g = (await (await groupPOST(req('/api/admin/training/groups', { body: { name: 'Morning crew', customer_ids: [parent.id, other.id] }, cookie: await adminCookie('staff') }))).json()) as { group: { id: string } };
    const tg = (await (await assign({ program_id: template.id, target: { kind: 'group', group_kind: 'training_group', group_ref: g.group.id }, start_date: TODAY })).json()) as { assignments: unknown[] };
    assert.equal(tg.assignments.length, 2);
    const empty = (await (await groupPOST(req('/api/admin/training/groups', { body: { name: 'Empty' }, cookie: await adminCookie('staff') }))).json()) as { group: { id: string } };
    assert.equal((await assign({ program_id: template.id, target: { kind: 'group', group_kind: 'training_group', group_ref: empty.group.id }, start_date: TODAY })).status, 422);

    const targets = (await (await targetsGET(req('/api/admin/training/targets', { cookie: await adminCookie('staff') }))).json()) as { clients: unknown[]; academy_groups: { ref: string; count: number }[]; training_groups: unknown[] };
    assert.equal(targets.academy_groups.find((x) => x.ref === 'foundation')!.count, 2);
    assert.equal(targets.training_groups.length, 2);
  });

  it('assigns a single session as a one-week program, and works out weeks and phases', async () => {
    const c = await customer('One Off', 'oneoff@example.com');
    const bike = (await listExercises()).find((e) => e.slug === 'assault-bike-intervals')!;
    const { session } = (await (await sessPOST(req('/api/admin/training/sessions', { body: { name: 'Bike finisher', blocks: [{ id: 'block001', name: 'Conditioning', items: [{ id: 'item0001', exercise_id: bike.id, prescription: { rounds: '8', work_s: '20', recovery_s: '40' } }] }] }, cookie: await adminCookie('staff') }))).json()) as { session: { id: string } };
    const r = (await (await assign({ session_id: session.id, target: { kind: 'client', customer_id: c.id }, start_date: TODAY })).json()) as { program: Program };
    assert.equal(r.program.weeks, 1);
    assert.equal(r.program.structure.days[0].title, 'Bike finisher');
    assert.equal((await assign({ target: { kind: 'client', customer_id: c.id }, start_date: TODAY })).status, 422, 'needs a program or session');

    assert.equal(weekOf(TODAY, TODAY), 1);
    assert.equal(weekOf(TODAY, addDays(TODAY, 13)), 2);
    assert.equal(weekOf(TODAY, addDays(TODAY, 14)), 3);
    assert.equal(weekOf(addDays(TODAY, 3), TODAY), 0, 'not started');
    const p = (await programs()).find((x) => x.name === PROJECT)!;
    assert.equal(phaseFor(p.structure, 30)!.label, 'Week 5 on: progressive overload');
  });
});
