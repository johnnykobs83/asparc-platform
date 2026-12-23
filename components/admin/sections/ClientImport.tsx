'use client';

import { useState } from 'react';
import { checkColumns, mapCliniko, parseCsv, type ClinikoMapResult, type ImportClient } from '@/lib/clients/cliniko';
import type { Match } from '@/lib/clients/import';
import { ApiError, api } from '../api';
import { Badge, Button, Drawer, ErrorNote, Notice } from '../ui';

const BATCH = 100;
const toRow = ({ visits, last_visit, shared_email_with, ...r }: ImportClient) => { void visits; void last_visit; void shared_email_with; return r; };

/**
 * Import clients from Cliniko: choose the Patients and Attendees exports, check the summary,
 * then import. Already-in-ASPARC clients (same email or mobile, or imported before) are skipped.
 */
export function ClientImport({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [patients, setPatients] = useState<Record<string, string>[] | null>(null);
  const [attendees, setAttendees] = useState<Record<string, string>[] | null>(null);
  const [mapped, setMapped] = useState<ClinikoMapResult | null>(null);
  const [matches, setMatches] = useState<Match[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [progress, setProgress] = useState<{ done: number; imported: number; skipped: number } | null>(null);
  const [finished, setFinished] = useState(false);
  const [tag, setTag] = useState('Body Tune');

  async function readFile(f: File | undefined, kind: 'patients' | 'attendees') {
    setErr(null); setMapped(null); setMatches(null);
    if (!f) return;
    const rows = parseCsv(await f.text());
    const problem = checkColumns(rows, kind);
    if (problem) { setErr(problem); return; }
    if (kind === 'patients') setPatients(rows); else setAttendees(rows);
  }

  async function check() {
    if (!patients) return;
    setErr(null); setBusy('Checking against your clients…');
    try {
      const m = mapCliniko(patients, attendees ?? [], new Date().toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' }), tag.trim() ? `Cliniko (${tag.trim()})` : 'Cliniko');
      const found: Match[] = [];
      for (let i = 0; i < m.clients.length; i += 250) {
        const r = await api<{ matches: Match[] }>('/api/admin/clients/import', { body: { action: 'check', rows: m.clients.slice(i, i + 250).map(toRow) } });
        found.push(...r.matches);
      }
      setMapped(m); setMatches(found);
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : 'Could not check the file.');
    } finally { setBusy(null); }
  }

  async function run() {
    if (!mapped || !matches) return;
    setErr(null); setBusy('Importing…');
    const skip = new Set(matches.map((m) => m.external_ref));
    const todo = mapped.clients.filter((c) => !skip.has(c.external_ref) && (c.email || c.phone));
    let imported = 0; let skipped = matches.length;
    setProgress({ done: 0, imported, skipped });
    try {
      for (let i = 0; i < todo.length; i += BATCH) {
        const r = await api<{ imported: number; skipped: Match[] }>('/api/admin/clients/import', { body: { action: 'import', rows: todo.slice(i, i + BATCH).map(toRow), tag: tag.trim() || undefined } });
        imported += r.imported; skipped += r.skipped.length;
        setProgress({ done: Math.min(i + BATCH, todo.length), imported, skipped });
      }
      setFinished(true);
      onDone();
    } catch (e) {
      setErr(`${e instanceof ApiError ? e.message : 'The import stopped.'} ${imported} clients were imported before it stopped – run the import again and it carries on without duplicates.`);
    } finally { setBusy(null); }
  }

  const matched = new Set((matches ?? []).map((m) => m.external_ref));
  const notMatched = mapped && matches ? mapped.clients.filter((c) => !matched.has(c.external_ref)) : [];
  // Every client needs an email or a phone, so those with neither can't be imported.
  const noContact = notMatched.filter((c) => !c.email && !c.phone);
  const fresh = notMatched.filter((c) => c.email || c.phone);
  const newCount = fresh.length;
  const missing = (k: keyof ImportClient) => fresh.filter((c) => !c[k]).length;
  const input = 'block w-full text-sm file:mr-3 file:rounded-md file:border-0 file:bg-royal file:px-3 file:py-2 file:font-semibold file:text-white';

  return (
    <Drawer open onClose={onClose} title="Import clients from Cliniko" wide>
      <div className="space-y-5 text-sm">
        {!mapped && (
          <>
            <p className="text-muted">In Cliniko go to <strong>Settings → Data exports</strong> and export <strong>Patients</strong> (and <strong>Attendees</strong> for visit history), with the dates set to “Any time”. Don’t open and re-save the files in Excel first.</p>
            <label className="block font-medium">Patients export (required)<input type="file" accept=".csv,text/csv" className={`${input} mt-1`} onChange={(e) => readFile(e.target.files?.[0], 'patients')} /></label>
            {patients && <p className="text-success">✓ {patients.length.toLocaleString('en-AU')} patients read</p>}
            <label className="block font-medium">Attendees export (optional – adds visit history)<input type="file" accept=".csv,text/csv" className={`${input} mt-1`} onChange={(e) => readFile(e.target.files?.[0], 'attendees')} /></label>
            {attendees && <p className="text-success">✓ {attendees.length.toLocaleString('en-AU')} appointments read</p>}
            <label className="block font-medium">Categorise these clients as
              <input className="mt-1 w-full rounded-lg border border-line px-3 py-2" value={tag} maxLength={40} onChange={(e) => setTag(e.target.value)} placeholder="e.g. Body Tune" />
              <span className="mt-1 block text-xs font-normal text-muted">Shown on each client and as a filter in Clients.</span>
            </label>
            <Notice>Only contact details and a visit-history note come across. Medicare numbers, medical alerts, treatment notes and account balances are left out. Clients who said no to email marketing in Cliniko are not opted in; everyone else is.</Notice>
            <Button onClick={check} disabled={!patients || !!busy}>{busy ?? 'Check the files'}</Button>
          </>
        )}
        {err && <ErrorNote message={err} />}

        {mapped && matches && !finished && (
          <>
            <div className="grid gap-2 sm:grid-cols-3">
              <Stat label={`New clients to import${tag.trim() ? ` as ${tag.trim()}` : ''}`} value={newCount} strong />
              <Stat label="Already in ASPARC (skipped)" value={matches.length} />
              <Stat label="Patients in the file" value={mapped.patients} />
              <Stat label="Opted in to marketing" value={fresh.filter((c) => c.consent_marketing).length} />
              <Stat label="Not opted in (said no in Cliniko)" value={fresh.filter((c) => !c.consent_marketing).length} />
              <Stat label="With visit history" value={fresh.filter((c) => c.visits > 0 || /Visit history/.test(c.note)).length} />
            </div>
            <p className="text-muted">
              Missing: email {missing('email')} · mobile {missing('phone')} · date of birth {missing('date_of_birth')} · address {missing('address')} · emergency contact {missing('emergency_contact_name')}. 
              {mapped.sharedEmails ? ` ${mapped.sharedEmails} share an email with a family member – the email stays on the most recently seen person and the note says whose it is.` : ''}
              {mapped.unlinkedAppointments ? ` ${mapped.unlinkedAppointments} appointments belong to patients not in the Patients file.` : ''}
            </p>
            {noContact.length > 0 && (
              <div>
                <p className="mb-1 font-semibold">Can’t import – no email or phone ({noContact.length})</p>
                <p className="mb-1 text-muted">Every client needs an email or a phone number. Add these by hand if you want them (their Cliniko visit history is in the Attendees file).</p>
                <ul className="max-h-40 space-y-0.5 overflow-auto rounded-lg border border-line p-2">
                  {noContact.map((c) => <li key={c.external_ref}>{c.full_name} <span className="text-muted">– {c.visits} visit{c.visits === 1 ? '' : 's'}{c.last_visit ? `, last ${c.last_visit}` : ''}{c.shared_email_with ? ` · shared an email with ${c.shared_email_with}` : ''}</span></li>)}
                </ul>
              </div>
            )}
            {mapped.problems.length > 0 && <Notice tone="warn">{mapped.problems.join(' ')}</Notice>}
            {matches.length > 0 && (
              <div>
                <p className="mb-1 font-semibold">Skipped – already in ASPARC</p>
                <ul className="max-h-40 space-y-0.5 overflow-auto rounded-lg border border-line p-2">
                  {matches.map((m) => <li key={m.external_ref}>{m.full_name} <span className="text-muted">– matched by {m.by} to {m.existing}</span></li>)}
                </ul>
              </div>
            )}
            {progress && (
              <div>
                <div className="h-2 overflow-hidden rounded-full bg-mist"><div className="h-full bg-royal transition-all" style={{ width: `${newCount ? Math.round((progress.done / newCount) * 100) : 100}%` }} /></div>
                <p className="mt-1 text-muted">{progress.imported.toLocaleString('en-AU')} imported…</p>
              </div>
            )}
            <div className="flex gap-2">
              <Button onClick={run} disabled={!!busy || newCount === 0}>{busy ?? `Import ${newCount.toLocaleString('en-AU')} clients`}</Button>
              <Button variant="ghost" onClick={() => { setMapped(null); setMatches(null); setProgress(null); }} disabled={!!busy}>Back</Button>
            </div>
          </>
        )}

        {finished && progress && (
          <Notice>
            <strong>Done.</strong> {progress.imported.toLocaleString('en-AU')} clients imported{progress.skipped ? `, ${progress.skipped} skipped as already in ASPARC` : ''}. Each has a note with their Cliniko visit history. <Badge tone="green">Import complete</Badge>
          </Notice>
        )}
      </div>
    </Drawer>
  );
}

function Stat({ label, value, strong }: { label: string; value: number; strong?: boolean }) {
  return (
    <div className={`rounded-lg border p-3 ${strong ? 'border-royal bg-sky-100' : 'border-line bg-white'}`}>
      <p className="text-xs text-muted">{label}</p>
      <p className="font-display text-2xl font-bold">{value.toLocaleString('en-AU')}</p>
    </div>
  );
}
