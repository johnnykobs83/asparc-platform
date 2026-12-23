/**
 * Cliniko → ASPARC client import: reads Cliniko's "Patients" and "Attendees" data exports (CSV)
 * and maps each patient to an ASPARC client record plus a visit-history note.
 *
 * Pure functions with no server imports, so the dashboard runs them in the browser and only
 * the mapped rows are sent to the server.
 *
 * Deliberately left out: Medicare and DVA numbers, medical alerts, treatment notes, appointment
 * notes, sex/gender, occupation and account balances. Client records hold contact details only.
 */

export interface ImportClient {
  external_ref: string;
  full_name: string;
  email: string | null;
  phone: string | null;
  date_of_birth: string | null;
  address: string | null;
  emergency_contact_name: string | null;
  emergency_contact_phone: string | null;
  consent_marketing: boolean;
  /** When the client was added in the old system (kept in the note). */
  note: string;
  /** Preview only: visits attended and the last one. */
  visits: number;
  last_visit: string | null;
  shared_email_with: string | null;
}

export interface ClinikoMapResult {
  clients: ImportClient[];
  patients: number;
  appointments: number;
  unlinkedAppointments: number;
  sharedEmails: number;
  saidNoToMarketing: number;
  problems: string[];
}

/** RFC 4180 CSV parser: quoted fields, doubled quotes, commas and newlines inside quotes, BOM. */
export function parseCsv(text: string): Record<string, string>[] {
  const src = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') { field += '"'; i++; }
        else quoted = false;
      } else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') { row.push(field); field = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++;
      row.push(field); field = '';
      if (row.length > 1 || row[0] !== '') rows.push(row);
      row = [];
    } else field += ch;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  const [head, ...body] = rows;
  if (!head) return [];
  const keys = head.map((h) => h.trim());
  return body.map((r) => Object.fromEntries(keys.map((k, i) => [k, r[i] ?? ''])));
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PATIENT_COLS = ['Patient ID', 'First Name', 'Last Name', 'Email', 'Mobile Phones', 'Date of Birth'];
const ATTENDEE_COLS = ['Patient ID', 'Start Time', 'Appointment Type', 'Practitioner', 'Arrived', 'Cancellation Time'];

/** Cliniko wraps phone numbers as ="0400 000 000" so spreadsheets keep the leading zero. */
const unwrap = (v: string | undefined) => {
  const t = (v ?? '').trim();
  const m = /^="(.*)"$/.exec(t);
  return (m ? m[1] : t).trim();
};
export const digitsOnly = (v: string | null | undefined) => (v ?? '').replace(/\D/g, '');
/** Australian numbers compare in national form: +61 4xx / 4xx → 04xx. */
export function normalisePhoneDigits(d: string): string {
  if (d.startsWith('614') && d.length === 11) return `0${d.slice(2)}`;
  if (d.startsWith('4') && d.length === 9) return `0${d}`;
  return d;
}
export function formatPhone(raw: string | undefined): string | null {
  const t = unwrap(raw);
  if (!t) return null;
  const first = t.split(/[,;/]| or /)[0].trim();
  const d = normalisePhoneDigits(digitsOnly(first));
  if (d.length < 8 || d.length > 15) return null;
  if (d.length === 10 && d.startsWith('04')) return `${d.slice(0, 4)} ${d.slice(4, 7)} ${d.slice(7)}`;
  if (d.length === 10 && d.startsWith('0')) return `${d.slice(0, 2)} ${d.slice(2, 6)} ${d.slice(6)}`;
  if (d.length === 8) return `${d.slice(0, 4)} ${d.slice(4)}`;
  return /^[+()\d\s-]{8,20}$/.test(first) ? first : d;
}
export function tidyName(raw: string | undefined): string {
  let s = (raw ?? '').replace(/\s+/g, ' ').trim().replace(/^[\s,.?;:-]+|[\s,.?;:-]+$/g, '');
  if (s && (s === s.toUpperCase() || s === s.toLowerCase())) {
    s = s
      .toLowerCase()
      .split(' ')
      .map((w) => (w.startsWith('mc') && w.length > 2 ? `Mc${w[2].toUpperCase()}${w.slice(3)}` : w.charAt(0).toUpperCase() + w.slice(1)))
      .join(' ')
      .replace(/(['-])(\p{L})/gu, (_, a: string, b: string) => a + b.toUpperCase());
  }
  return s;
}
function validDob(v: string | undefined): string | null {
  const t = (v ?? '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(t)) return null;
  const d = new Date(`${t}T00:00:00Z`);
  const y = d.getUTCFullYear();
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === t && y >= 1900 && y <= new Date().getUTCFullYear() ? t : null;
}
/** Cliniko keeps the emergency contact as one line, e.g. "Jane (wife) - 0411 000 000". */
export function splitEmergency(raw: string | undefined): [string | null, string | null] {
  const v = (raw ?? '').replace(/\s+/g, ' ').trim();
  if (!v) return [null, null];
  const m = /(\+?\d[\d\s()-]{6,}\d)[\s.]*$/.exec(v) ?? /^(\+?\d[\d\s()-]{6,}\d)/.exec(v) ?? /(\+?\d[\d\s()-]{6,}\d)/.exec(v);
  if (!m) return [v.slice(0, 120), null];
  const name = (v.slice(0, m.index) + ' ' + v.slice(m.index + m[0].length)).replace(/\s+/g, ' ').replace(/^[\s\-–:,;.]+|[\s\-–:,;.]+$/g, '');
  return [name.slice(0, 120) || null, formatPhone(m[1])];
}
/** "2015-03-05 12:38:16 +1100" → Date */
function clinikoTime(v: string | undefined): Date | null {
  const m = /^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}:\d{2}) ([+-]\d{2})(\d{2})$/.exec((v ?? '').trim());
  if (!m) return null;
  const d = new Date(`${m[1]}T${m[2]}${m[3]}:${m[4]}`);
  return Number.isNaN(d.getTime()) ? null : d;
}
const day = (d: Date) => d.toLocaleDateString('en-AU', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Australia/Melbourne' });
const dayTime = (d: Date) => `${day(d)} ${d.toLocaleTimeString('en-AU', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Australia/Melbourne' })}`;
const typeName = (t: string) => t.replace(/\s*\(approx[^)]*\)/i, '').trim();

export function checkColumns(rows: Record<string, string>[], kind: 'patients' | 'attendees'): string | null {
  const need = kind === 'patients' ? PATIENT_COLS : ATTENDEE_COLS;
  if (!rows.length) return `The ${kind} file is empty.`;
  const missing = need.filter((c) => !(c in rows[0]));
  return missing.length ? `This doesn't look like Cliniko's ${kind === 'patients' ? 'Patients' : 'Attendees'} export – missing column${missing.length > 1 ? 's' : ''}: ${missing.join(', ')}.` : null;
}

/**
 * Maps the two exports. `importedOn` is shown in the note ("opted in at import …").
 * Marketing: everyone is opted in except patients who said no to email marketing in Cliniko.
 */
export function mapCliniko(patients: Record<string, string>[], attendees: Record<string, string>[], importedOn: string, source = 'Cliniko'): ClinikoMapResult {
  const problems: string[] = [];
  const visits = new Map<string, Record<string, string>[]>();
  for (const a of attendees) {
    const id = a['Patient ID']?.trim();
    if (!id) continue;
    (visits.get(id) ?? visits.set(id, []).get(id)!).push(a);
  }
  const ids = new Set(patients.map((p) => p['Patient ID']?.trim()));
  const unlinked = attendees.filter((a) => !ids.has(a['Patient ID']?.trim())).length;

  const clients: (ImportClient & { _created: string; _last: string; _shared?: string })[] = [];
  for (const p of patients) {
    const id = p['Patient ID']?.trim();
    if (!id) { problems.push('A patient row has no Patient ID and was skipped.'); continue; }
    if (/E\+/i.test(id)) problems.push(`Patient ID ${id} looks shortened by a spreadsheet – export again without opening the file in Excel.`);
    const first = tidyName(p['Preferred First Name'] || p['First Name']);
    const last = tidyName(p['Last Name']);
    const full_name = `${first} ${last}`.trim();
    if (!full_name) { problems.push(`Patient ${id} has no name and was skipped.`); continue; }
    const rawEmail = (p['Email'] ?? '').trim().toLowerCase();
    const email = rawEmail && EMAIL_RE.test(rawEmail) ? rawEmail : null;
    let phone = formatPhone(p['Mobile Phones']);
    for (const k of ['Home Phones', 'Work Phones', 'Other Phones']) if (!phone) phone = formatPhone(p[k]);
    const suburbLine = [p['Suburb'], p['State'], p['Postcode']].map((x) => (x ?? '').trim()).filter(Boolean).join(' ');
    const address = [p['Address1'], p['Address2'], p['Address3']].map((x) => (x ?? '').trim()).concat(suburbLine).filter(Boolean).join(', ') || null;
    const [ecName, ecPhone] = splitEmergency(p['Emergency Contact']);
    clients.push({
      external_ref: `cliniko:${id}`,
      full_name: full_name.slice(0, 160),
      email,
      phone,
      date_of_birth: validDob(p['Date of Birth']),
      address: address ? address.slice(0, 300) : null,
      emergency_contact_name: ecName,
      emergency_contact_phone: ecPhone,
      consent_marketing: (p['Accepts email marketing'] ?? '').trim().toLowerCase() !== 'false',
      note: '',
      visits: 0,
      last_visit: null,
      shared_email_with: null,
      _created: p['Created At'] ?? '',
      _last: p['Last Appointment'] ?? '',
    });
  }

  // One email per client in ASPARC: when family members share one, the most recently seen keeps it.
  const byEmail = new Map<string, typeof clients>();
  for (const c of clients) if (c.email) (byEmail.get(c.email) ?? byEmail.set(c.email, []).get(c.email)!).push(c);
  let sharedEmails = 0;
  for (const [em, group] of byEmail) {
    if (group.length < 2) continue;
    group.sort((a, b) => (b._last || '').localeCompare(a._last || '') || b._created.localeCompare(a._created));
    for (const c of group.slice(1)) { c.shared_email_with = group[0].full_name; c._shared = em; c.email = null; sharedEmails++; }
  }

  for (const c of clients) {
    const id = c.external_ref.slice('cliniko:'.length);
    const v = (visits.get(id) ?? []).slice().sort((a, b) => (a['Start Time'] ?? '').localeCompare(b['Start Time'] ?? ''));
    const created = clinikoTime(c._created);
    const lines = [`Imported from ${source}, patient ID ${id}. In ${source} since ${created ? day(created) : 'unknown'}.`];
    lines.push(`Marketing emails: ${c.consent_marketing ? `opted in at import, ${importedOn}.` : `NOT opted in – this client said no to email marketing in ${source}.`}`);
    if (c._shared) lines.push(`Shared email ${c._shared} with ${c.shared_email_with} in ${source}, so it is kept on their record only.`);
    if (v.length) {
      const cancelled = v.filter((a) => (a['Cancellation Time'] ?? '').trim());
      const attended = v.filter((a) => a['Arrived'] === 'true' && !(a['Cancellation Time'] ?? '').trim());
      const dna = v.filter((a) => a['Arrived'] === 'false' && !(a['Cancellation Time'] ?? '').trim());
      const f = attended.length ? clinikoTime(attended[0]['Start Time']) : null;
      const l = attended.length ? clinikoTime(attended[attended.length - 1]['Start Time']) : null;
      c.visits = attended.length;
      c.last_visit = l ? l.toISOString().slice(0, 10) : null;
      lines.push(`Visits: ${attended.length} attended${f && l ? ` (${day(f)} to ${day(l)})` : ''}, ${cancelled.length} cancelled, ${dna.length} did not arrive.`);
      const count = (xs: string[]) => [...xs.reduce((m, x) => m.set(x, (m.get(x) ?? 0) + 1), new Map<string, number>())].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ×${n}`).join(', ');
      if (attended.length) {
        lines.push(`Seen by: ${count(attended.map((a) => a['Practitioner'] ?? ''))}`);
        lines.push(`Appointment types: ${count(attended.map((a) => typeName(a['Appointment Type'] ?? '')))}`);
      }
      let body = `${lines.join('\n')}\n\nVisit history (newest first):\n`;
      const hist = v.slice().reverse();
      for (let i = 0; i < hist.length; i++) {
        const a = hist[i];
        const t = clinikoTime(a['Start Time']);
        const status = (a['Cancellation Time'] ?? '').trim() ? ' · cancelled' : a['Arrived'] === 'false' ? ' · did not arrive' : a['Arrived'] === 'true' ? '' : ' · not marked';
        const line = `${t ? dayTime(t) : a['Start Time']} · ${typeName(a['Appointment Type'] ?? '')} · ${a['Practitioner'] ?? ''}${status}`;
        if (body.length + line.length + 60 > 3990) { body += `…and ${hist.length - i} earlier appointments.`; break; }
        body += `${line}\n`;
      }
      c.note = body.trim();
    } else {
      lines.push(`No appointments in the ${source} attendee export.`);
      c.note = lines.join('\n');
    }
  }

  return {
    clients: clients.map(({ _created, _last, _shared, ...c }) => { void _created; void _last; void _shared; return c; }),
    patients: patients.length,
    appointments: attendees.length,
    unlinkedAppointments: unlinked,
    sharedEmails,
    saidNoToMarketing: clients.filter((c) => !c.consent_marketing).length,
    problems: [...new Set(problems)].slice(0, 20),
  };
}
