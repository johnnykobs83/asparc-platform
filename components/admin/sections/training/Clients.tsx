'use client';

import { useMemo, useState } from 'react';
import { MEASUREMENT_FIELDS, type ActivityLog, type BodyMeasurement, type NutritionTarget, type TrainingAssignment, type TrainingGroup, type TrainingProgram, type WorkoutLog } from '@/lib/db/types';
import type { ProgramPhase } from '@/lib/training/programs';
import { ApiError, api, fmtDate, useApi } from '../../api';
import { Badge, Button, DataTable, Drawer, ErrorNote, Loading, Notice, Panel, useToast } from '../../ui';
import { ProgramEditor, structureOf } from './Programs';
import { useExerciseMap } from './Sessions';
import { WorkoutLogView } from './LogView';
import { topSet, type LogEntry } from '@/lib/training/logs';
import { describePrescription } from '@/lib/training/prescription';
import type { ReportProgram } from '@/lib/training/sent';

const errText = (e: unknown) => {
  if (e instanceof ApiError && e.fields && Object.keys(e.fields).length) return Object.values(e.fields).join(' ');
  return e instanceof Error ? e.message : String(e);
};
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Australia/Melbourne' }).format(new Date());
export const MEASUREMENT_LABEL: Record<string, string> = { weight_kg: 'Weight (kg)', height_cm: 'Height (cm)', chest_cm: 'Chest (cm)', waist_cm: 'Waist (cm)', shoulders_cm: 'Shoulders (cm)', arm_left_cm: 'Left arm (cm)', arm_right_cm: 'Right arm (cm)', thigh_left_cm: 'Left thigh (cm)', thigh_right_cm: 'Right thigh (cm)', body_fat_pct: 'Body fat (%)' };
const STATUS_TONE = { active: 'green', paused: 'amber', completed: 'blue', cancelled: 'neutral' } as const;

interface Row extends TrainingAssignment {
  client_name: string;
  client_email: string | null;
  program_name: string;
  weeks: number | null;
  week: number;
  sessions_logged: number;
  last_logged: string | null;
}

/** Who is on which program, training groups, and each client's progress. */
export function ClientsTab({ refreshKey }: { refreshKey: number }) {
  const { data, error, loading, reload } = useApi<{ assignments: Row[]; report_programs?: ReportProgram[] }>(`/api/admin/training/assignments?k=${refreshKey}`);
  const [openReport, setOpenReport] = useState<ReportProgram | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const { toast, toastNode } = useToast();
  return (
    <div className="space-y-5">
      {toastNode}
      <Panel title="Clients on programs">
        {error && <ErrorNote message={error} />}
        {loading && !data && <Loading />}
        {data && (
          <DataTable
            rows={data.assignments}
            search={(a) => `${a.client_name} ${a.client_email ?? ''} ${a.program_name} ${a.created_by ?? ''}`}
            onRowClick={(a) => setOpen(a.id)}
            empty="Nobody is on a program yet. Open a program and click Assign."
            columns={[
              { key: 'client', header: 'Client', sortValue: (a) => a.client_name, render: (a) => <span className="font-medium">{a.client_name}</span> },
              { key: 'program', header: 'Program', render: (a) => a.program_name },
              { key: 'sent', header: 'Sent', sortValue: (a) => a.created_at, render: (a) => <span>{fmtDate(a.created_at, false)}{a.created_by ? <span className="text-muted"> · {a.created_by}</span> : null}</span> },
              { key: 'week', header: 'Week', sortValue: (a) => a.week, render: (a) => (a.week === 0 ? `Starts ${fmtDate(a.start_date, false)}` : `${a.week}${a.weeks ? ` of ${a.weeks}` : ''}`) },
              { key: 'logged', header: 'Sessions logged', sortValue: (a) => a.sessions_logged, render: (a) => `${a.sessions_logged}${a.last_logged ? ` · last ${fmtDate(a.last_logged, false)}` : ''}` },
              { key: 'status', header: 'Status', render: (a) => <Badge tone={STATUS_TONE[a.status]}>{a.status}</Badge> },
            ]}
          />
        )}
      </Panel>
      <Panel title="Programs sent from testing reports">
        <p className="mb-3 text-sm text-muted">Programs you shared on a Performance Testing or Movement Analysis report. Click one to see exactly what was sent.</p>
        {data && (
          <DataTable
            rows={data.report_programs ?? []}
            search={(r) => `${r.client_name} ${r.source_label} ${r.shared_by ?? ''}`}
            onRowClick={(r) => setOpenReport(r)}
            empty="No programs shared from reports yet."
            columns={[
              { key: 'client', header: 'Client', sortValue: (r) => r.client_name, render: (r) => <span className="font-medium">{r.client_name}</span> },
              { key: 'from', header: 'From', render: (r) => r.source_label },
              { key: 'sent', header: 'Sent', sortValue: (r) => r.shared_at, render: (r) => <span>{fmtDate(r.shared_at, false)}{r.shared_by ? <span className="text-muted"> · {r.shared_by}</span> : null}</span> },
              { key: 'size', header: 'Program', render: (r) => `${r.phases.length} phase${r.phases.length === 1 ? '' : 's'} · ${r.phases.reduce((t, p) => t + p.items.length, 0)} exercises` },
              { key: 'seen', header: 'Client', render: (r) => (r.started ? <Badge tone="green">started it</Badge> : r.viewed_at ? <Badge tone="blue">opened</Badge> : <Badge tone="neutral">not opened</Badge>) },
            ]}
          />
        )}
      </Panel>
      <GroupsPanel />
      {openReport && <ReportProgramDrawer r={openReport} onClose={() => setOpenReport(null)} />}
      {open && <AssignmentDrawer id={open} onClose={() => setOpen(null)} onChanged={async (msg) => { toast(msg); await reload(); }} />}
    </div>
  );
}

/** A program shared on a testing report, exactly as the client received it. */
function ReportProgramDrawer({ r, onClose }: { r: ReportProgram; onClose: () => void }) {
  return (
    <Drawer open onClose={onClose} title={r.client_name} wide>
      <div className="space-y-4 text-sm">
        <div>
          <p className="font-semibold">{r.source_label}</p>
          <p className="text-muted">
            Sent {fmtDate(r.shared_at)}{r.shared_by ? ` by ${r.shared_by}` : ''}
            {r.emailed_at ? ` · emailed ${fmtDate(r.emailed_at)}` : ''}
            {r.viewed_at ? ` · opened ${fmtDate(r.viewed_at)}` : ' · not opened yet'}
            {r.started ? ' · client clicked “start the program”' : ''}
          </p>
        </div>
        {r.phases.map((p, i) => (
          <section key={i} className="rounded-lg border border-line p-3">
            <h3 className="font-semibold">{p.weeks ?? `Phase ${i + 1}`}</h3>
            {p.focus && <p className="text-muted">{p.focus}</p>}
            <ol className="mt-2 space-y-1.5">
              {p.items.map((it, j) => (
                <li key={j}>
                  <span className="font-medium">{it.name}</span>{it.dose ? <span> – {it.dose}</span> : null}
                  {it.cue && <span className="block text-muted">{it.cue}</span>}
                </li>
              ))}
            </ol>
          </section>
        ))}
        <p className="text-muted">To turn this into a full Training IQ program the client can log, build it in Programs and click Assign.</p>
      </div>
    </Drawer>
  );
}

interface Detail {
  assignment: TrainingAssignment;
  program: TrainingProgram | null;
  customer: { id: string; full_name: string; email: string | null; phone: string | null } | null;
  member: { id: string; email: string; active: boolean; access_training: boolean; password_set: boolean } | null;
  week: number;
  phase: ProgramPhase | null;
  logs: WorkoutLog[];
  activities: ActivityLog[];
  health_visible: boolean;
  nutrition: NutritionTarget | null;
  nutrition_history: NutritionTarget[];
  measurements: BodyMeasurement[];
  can_set_nutrition: boolean;
}

function AssignmentDrawer({ id, onClose, onChanged }: { id: string; onClose: () => void; onChanged: (msg: string) => void }) {
  const { data, error, loading, reload } = useApi<Detail>(`/api/admin/training/assignments/${id}`);
  const lib = useExerciseMap();
  const [editing, setEditing] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [nut, setNut] = useState({ effective_from: today(), calories: '', protein_g: '', carbs_g: '', fat_g: '', notes: '' });
  const [meas, setMeas] = useState<Record<string, string>>({ measured_on: today() });
  const [openLog, setOpenLog] = useState<string | null>(null);

  async function setStatus(status: TrainingAssignment['status']) {
    try {
      await api(`/api/admin/training/assignments/${id}`, { method: 'PATCH', body: { status } });
      await reload();
      onChanged(`Program ${status}`);
    } catch (e) {
      setErr(errText(e));
    }
  }
  async function saveNutrition() {
    setErr(null);
    try {
      const body = Object.fromEntries(Object.entries(nut).filter(([, v]) => v !== '').map(([k, v]) => [k, k === 'effective_from' || k === 'notes' ? v : Number(v)]));
      await api(`/api/admin/training/assignments/${id}/nutrition`, { body });
      setNut({ effective_from: today(), calories: '', protein_g: '', carbs_g: '', fat_g: '', notes: '' });
      await reload();
      onChanged('Nutrition targets updated');
    } catch (e) {
      setErr(errText(e));
    }
  }
  async function saveMeasurement() {
    setErr(null);
    try {
      const body = Object.fromEntries(Object.entries(meas).filter(([, v]) => v !== '').map(([k, v]) => [k, k === 'measured_on' || k === 'notes' ? v : Number(v)]));
      await api(`/api/admin/training/assignments/${id}/measurements`, { body });
      setMeas({ measured_on: today() });
      await reload();
      onChanged('Measurements saved');
    } catch (e) {
      setErr(errText(e));
    }
  }

  if (editing && data?.program)
    return (
      <Drawer open onClose={onClose} title={`${data.customer?.full_name ?? 'Client'} – edit program`} wide>
        <ProgramEditor
          program={data.program}
          exercises={lib.map}
          copyFor={data.assignment.athlete_name ?? data.customer?.full_name ?? 'this client'}
          onClose={() => setEditing(false)}
          onSaved={async (_p, msg) => {
            setEditing(false);
            await reload();
            onChanged(msg);
          }}
        />
      </Drawer>
    );

  const a = data?.assignment;
  const s = data?.program ? structureOf(data.program) : null;
  const name = a?.athlete_name ?? data?.customer?.full_name ?? 'Client';
  const profile = (a?.profile ?? {}) as Record<string, string | number>;
  const PROFILE_LABEL: Record<string, string> = { age: 'Age', height_cm: 'Height (cm)', start_weight_kg: 'Starting weight (kg)', days_per_week: 'Days a week', facility: 'Facility', experience: 'Experience', objective: 'Objective' };
  return (
    <Drawer open onClose={onClose} title={name} wide>
      {(error || err) && <ErrorNote message={(error || err)!} />}
      {loading && !data && <Loading />}
      {data && a && s && (
        <div className="space-y-5 text-sm">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="font-semibold">{data.program?.name}</p>
              <p className="text-muted">
                {data.week === 0 ? `Starts ${fmtDate(a.start_date, false)}` : `Week ${Math.min(data.week, data.program?.weeks ?? data.week)} of ${data.program?.weeks}`} · coach {a.coach ?? '–'}
                {a.group_kind ? ` · from a group (${a.group_kind.replace('_', ' ')})` : ''}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Badge tone={STATUS_TONE[a.status]}>{a.status}</Badge>
              <Button size="sm" variant="secondary" onClick={() => setEditing(true)}>Edit program</Button>
              {a.status === 'active' ? <Button size="sm" variant="secondary" onClick={() => setStatus('paused')}>Pause</Button> : a.status === 'paused' ? <Button size="sm" variant="secondary" onClick={() => setStatus('active')}>Resume</Button> : null}
              {(a.status === 'active' || a.status === 'paused') && <Button size="sm" variant="ghost" onClick={() => window.confirm('Mark this program completed?') && setStatus('completed')}>Complete</Button>}
            </div>
          </div>
          {data.phase && (
            <Notice>
              <strong>{data.phase.label}.</strong> {[data.phase.sets, data.phase.rir ? `about ${data.phase.rir} reps in reserve` : null].filter(Boolean).join(', ')}
              {data.phase.guidance ? ` – ${data.phase.guidance}` : ''}
            </Notice>
          )}
          {data.member ? (
            !data.member.access_training || !data.member.active ? (
              <Notice tone="warn">{name} has a member login ({data.member.email}) but Training access is off – switch it on in Members & Resources so they can see this program.</Notice>
            ) : !data.member.password_set ? (
              <Notice tone="warn">{name}’s member login is set up but they haven’t set a password yet. Send the invite again from Members & Resources.</Notice>
            ) : null
          ) : (
            <Notice tone="warn">{name} has no member login yet, so they can’t see or log this program. Add one in Members & Resources (link it to this client and tick Training).</Notice>
          )}
          {Object.keys(profile).length > 0 && (
            <div className="grid gap-x-6 gap-y-1 rounded-lg bg-mist p-3 sm:grid-cols-2">
              {Object.entries(profile).map(([k, v]) => (
                <p key={k}><span className="text-muted">{PROFILE_LABEL[k] ?? k}:</span> {String(v)}</p>
              ))}
            </div>
          )}

          <section>
            <h3 className="mb-1 font-semibold">What you sent</h3>
            <p className="mb-2 text-muted">Sent {fmtDate(a.created_at, false)}{a.created_by ? ` by ${a.created_by}` : ''} · starts {fmtDate(a.start_date, false)}. Tap a day to see every exercise and prescription.</p>
            <div className="divide-y divide-line rounded-lg border border-line">
              {s.days.map((d) => (
                <details key={d.key} className="group">
                  <summary className="flex cursor-pointer items-center justify-between px-3 py-2 hover:bg-mist">
                    <span><span className="font-medium">{d.label}</span>{d.title ? ` – ${d.title}` : ''}</span>
                    <span className="text-muted">{d.blocks.reduce((t, b) => t + b.items.length, 0)} exercises</span>
                  </summary>
                  <div className="space-y-3 px-3 pb-3">
                    {d.blocks.map((b) => (
                      <div key={b.id}>
                        <p className="text-xs font-semibold uppercase tracking-wide text-muted">{b.name}{b.duration_min ? ` · ${b.duration_min} min` : ''}</p>
                        {b.instructions && <p className="text-muted">{b.instructions}</p>}
                        <ol className="mt-1 space-y-0.5">
                          {b.items.map((it) => {
                            const ex = lib.map.get(it.exercise_id);
                            return (
                              <li key={it.id}>
                                <span className="font-medium">{ex?.name ?? 'Exercise'}</span>
                                {ex && <span className="text-muted"> – {describePrescription(ex.category, it.prescription) || 'no prescription set'}</span>}
                                {it.notes ? <span className="text-muted"> · {it.notes}</span> : null}
                              </li>
                            );
                          })}
                        </ol>
                      </div>
                    ))}
                  </div>
                </details>
              ))}
            </div>
            {s.activities.length > 0 && <p className="mt-2 text-muted">Activity: {s.activities.map((x) => `${x.label} ${x.target}${x.optional ? ' (optional)' : ''}`).join(' · ')}</p>}
          </section>

          <section>
            <h3 className="mb-2 font-semibold">Logged training · prescribed vs actual</h3>
            {data.logs.length === 0 ? (
              <p className="text-muted">No sessions logged yet.</p>
            ) : (
              <ul className="divide-y divide-line rounded-lg border border-line">
                {data.logs.map((l) => (
                  <li key={l.id}>
                    <button type="button" className="flex w-full items-center justify-between px-3 py-2 text-left hover:bg-mist" onClick={() => setOpenLog(openLog === l.id ? null : l.id)}>
                      <span><span className="font-medium">{fmtDate(l.performed_on, false)}</span> · {l.title ?? l.day_key}{l.week ? ` · week ${l.week}` : ''}</span>
                      <span className="text-xs text-muted">{(l.entries as unknown[]).length} exercises{l.session_rpe != null ? ` · RPE ${l.session_rpe}` : ''}</span>
                    </button>
                    {openLog === l.id && <div className="border-t border-line p-3"><WorkoutLogView log={l} exercises={lib.map} /></div>}
                  </li>
                ))}
              </ul>
            )}
            {data.activities.length > 0 && (
              <p className="mt-2 text-muted">
                Recent activity: {data.activities.slice(0, 6).map((x) => `${fmtDate(x.performed_on, false)} ${x.kind}${x.steps ? ` ${x.steps.toLocaleString('en-AU')} steps` : ''}${x.duration_min ? ` ${x.duration_min} min` : ''}`).join(' · ')}
              </p>
            )}
          </section>

          <ProgressTable logs={data.logs} />

          {data.health_visible ? (
            <>
              <section>
                <h3 className="mb-2 font-semibold">Daily nutrition targets</h3>
                {data.nutrition ? (
                  <p>
                    {[data.nutrition.calories && `${data.nutrition.calories.toLocaleString('en-AU')} kcal`, data.nutrition.protein_g && `${data.nutrition.protein_g} g protein`, data.nutrition.carbs_g && `~${data.nutrition.carbs_g} g carbs`, data.nutrition.fat_g && `~${data.nutrition.fat_g} g fat`].filter(Boolean).join(' · ')}
                    <span className="text-muted"> · from {fmtDate(data.nutrition.effective_from, false)} by {data.nutrition.set_by}</span>
                  </p>
                ) : (
                  <p className="text-muted">No targets set.</p>
                )}
                {data.can_set_nutrition && (
                  <div className="mt-2 flex flex-wrap items-end gap-2">
                    <label className="text-xs text-muted">From<input type="date" className="mt-0.5 block rounded-md border border-line px-2 py-1 text-sm text-charcoal" value={nut.effective_from} onChange={(e) => setNut({ ...nut, effective_from: e.target.value })} /></label>
                    {([['calories', 'kcal'], ['protein_g', 'Protein g'], ['carbs_g', 'Carbs g'], ['fat_g', 'Fat g']] as const).map(([k, l]) => (
                      <label key={k} className="text-xs text-muted">{l}<input type="number" className="mt-0.5 block w-24 rounded-md border border-line px-2 py-1 text-sm text-charcoal" value={nut[k]} onChange={(e) => setNut({ ...nut, [k]: e.target.value })} /></label>
                    ))}
                    <Button size="sm" onClick={saveNutrition} disabled={!nut.calories && !nut.protein_g && !nut.carbs_g && !nut.fat_g}>Set new targets</Button>
                  </div>
                )}
              </section>
              <section>
                <h3 className="mb-2 font-semibold">Body measurements</h3>
                {data.measurements.length > 0 ? (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[640px] text-xs">
                      <thead className="text-left text-muted"><tr><th className="py-1 pr-2">Date</th>{MEASUREMENT_FIELDS.map((k) => <th key={k} className="py-1 pr-2">{MEASUREMENT_LABEL[k]}</th>)}</tr></thead>
                      <tbody>{data.measurements.map((m) => <tr key={m.id} className="border-t border-line"><td className="py-1 pr-2">{fmtDate(m.measured_on, false)}</td>{MEASUREMENT_FIELDS.map((k) => <td key={k} className="py-1 pr-2 tabular-nums">{m[k] ?? '–'}</td>)}</tr>)}</tbody>
                    </table>
                  </div>
                ) : (
                  <p className="text-muted">No measurements yet.</p>
                )}
                <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-6">
                  <label className="text-xs text-muted">Date<input type="date" className="mt-0.5 block w-full rounded-md border border-line px-2 py-1 text-sm text-charcoal" value={meas.measured_on} onChange={(e) => setMeas({ ...meas, measured_on: e.target.value })} /></label>
                  {MEASUREMENT_FIELDS.map((k) => (
                    <label key={k} className="text-xs text-muted">{MEASUREMENT_LABEL[k]}<input type="number" step="0.1" className="mt-0.5 block w-full rounded-md border border-line px-2 py-1 text-sm text-charcoal" value={meas[k] ?? ''} onChange={(e) => setMeas({ ...meas, [k]: e.target.value })} /></label>
                  ))}
                </div>
                <Button size="sm" className="mt-2" onClick={saveMeasurement} disabled={!MEASUREMENT_FIELDS.some((k) => meas[k])}>Save measurements</Button>
                <p className="mt-1 text-xs text-muted">Only enter what was measured – blanks stay blank.</p>
              </section>
            </>
          ) : (
            <p className="text-muted">Nutrition targets and measurements are visible to {name}’s coach, owners and managers.</p>
          )}
        </div>
      )}
    </Drawer>
  );
}

interface ClientOpt {
  id: string;
  name: string;
  email: string | null;
}

/** Ad-hoc training groups of any clients. */
function GroupsPanel() {
  const { data, error, reload } = useApi<{ groups: TrainingGroup[] }>('/api/admin/training/groups');
  const targets = useApi<{ clients: ClientOpt[] }>('/api/admin/training/targets');
  const [edit, setEdit] = useState<TrainingGroup | 'new' | null>(null);
  const byId = useMemo(() => new Map((targets.data?.clients ?? []).map((c) => [c.id, c])), [targets.data]);
  return (
    <Panel title="Training groups" actions={<Button size="sm" variant="secondary" onClick={() => setEdit('new')}>New group</Button>}>
      {error && <ErrorNote message={error} />}
      {data && data.groups.length === 0 && <p className="text-sm text-muted">Group clients who train together (e.g. a morning crew) to assign them one program.</p>}
      <ul className="divide-y divide-line">
        {data?.groups.map((g) => (
          <li key={g.id} className="flex items-center justify-between py-2 text-sm">
            <span><span className="font-medium">{g.name}</span> <span className="text-muted">· {g.customer_ids.map((c) => byId.get(c)?.name ?? '…').join(', ') || 'nobody yet'}</span></span>
            <Button size="sm" variant="ghost" onClick={() => setEdit(g)}>Edit</Button>
          </li>
        ))}
      </ul>
      {edit && targets.data && <GroupDrawer group={edit === 'new' ? null : edit} clients={targets.data.clients} onClose={() => setEdit(null)} onSaved={async () => { setEdit(null); await reload(); }} />}
    </Panel>
  );
}

function GroupDrawer({ group, clients, onClose, onSaved }: { group: TrainingGroup | null; clients: ClientOpt[]; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState(group?.name ?? '');
  const [ids, setIds] = useState<string[]>(group?.customer_ids ?? []);
  const [q, setQ] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const shown = clients.filter((c) => !q || `${c.name} ${c.email ?? ''}`.toLowerCase().includes(q.toLowerCase())).slice(0, 80);
  async function save(archived = false) {
    try {
      if (group) await api(`/api/admin/training/groups/${group.id}`, { method: 'PATCH', body: archived ? { archived: true } : { name, customer_ids: ids } });
      else await api('/api/admin/training/groups', { body: { name, customer_ids: ids } });
      onSaved();
    } catch (e) {
      setErr(errText(e));
    }
  }
  return (
    <Drawer open onClose={onClose} title={group ? `Edit ${group.name}` : 'New training group'}>
      <div className="space-y-3 text-sm">
        <label className="block font-medium">Name<input className="mt-1 w-full rounded-md border border-line px-3 py-2" maxLength={120} value={name} onChange={(e) => setName(e.target.value)} /></label>
        <input className="w-full rounded-md border border-line px-3 py-2" placeholder="Search clients" value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="max-h-72 overflow-y-auto rounded-lg border border-line">
          {shown.map((c) => (
            <label key={c.id} className="flex items-center gap-2 px-3 py-1.5 hover:bg-mist">
              <input type="checkbox" checked={ids.includes(c.id)} onChange={(e) => setIds(e.target.checked ? [...ids, c.id] : ids.filter((x) => x !== c.id))} />
              {c.name} <span className="text-xs text-muted">{c.email}</span>
            </label>
          ))}
        </div>
        <p className="text-xs text-muted">{ids.length} selected</p>
        {err && <ErrorNote message={err} />}
        <div className="flex gap-2">
          <Button onClick={() => save()} disabled={name.trim().length < 2}>Save</Button>
          {group && <Button variant="ghost" className="text-danger" onClick={() => window.confirm('Archive this group?') && save(true)}>Archive</Button>}
        </div>
      </div>
    </Drawer>
  );
}

/** Top set per resistance exercise across the logged sessions (oldest → newest). */
function ProgressTable({ logs }: { logs: WorkoutLog[] }) {
  const rows = useMemo(() => {
    const by = new Map<string, { name: string; sets: { date: string; text: string }[] }>();
    for (const l of [...logs].sort((a, b) => a.performed_on.localeCompare(b.performed_on)))
      for (const e of l.entries as LogEntry[]) {
        if (e.category !== 'resistance' || !e.done) continue;
        const t = topSet(e.rows);
        if (!t) continue;
        const r = by.get(e.exercise_id) ?? { name: e.name, sets: [] };
        r.sets.push({ date: l.performed_on, text: `${t.weight_kg} kg${t.reps != null ? ` × ${t.reps}` : ''}` });
        by.set(e.exercise_id, r);
      }
    return [...by.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [logs]);
  if (!rows.length) return null;
  return (
    <section>
      <h3 className="mb-2 font-semibold">Progress · top set per exercise</h3>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[520px] text-xs">
          <tbody className="divide-y divide-line">
            {rows.map((r) => (
              <tr key={r.name}>
                <td className="py-1.5 pr-3 font-medium">{r.name}</td>
                {r.sets.slice(-6).map((x, i) => (
                  <td key={i} className="py-1.5 pr-3 tabular-nums"><span className="block">{x.text}</span><span className="text-muted">{fmtDate(x.date, false).replace(/ \d{4}$/, '')}</span></td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
