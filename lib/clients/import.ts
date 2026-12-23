import { z } from 'zod';
import { db } from '../db';
import type { Customer } from '../db/types';
import { HttpError } from '../http/respond';
import { digitsOnly, normalisePhoneDigits } from './cliniko';

/**
 * Bulk client import (Cliniko first). The browser maps the export and sends rows in batches;
 * each batch is checked against the live client list again, so the import is safe to re-run:
 * anyone already in ASPARC – same import reference, same email or same mobile – is skipped.
 */
const opt = (n: number) => z.string().trim().max(n).nullable().optional().transform((v) => (v ? v : null));
export const ImportRow = z.object({
  external_ref: z.string().trim().min(3).max(80),
  full_name: z.string().trim().min(1).max(160),
  email: z.string().trim().toLowerCase().email().max(200).nullable().optional().transform((v) => v || null),
  phone: z.string().trim().regex(/^[+()\d\s-]{8,20}$/).nullable().optional().transform((v) => v || null),
  date_of_birth: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional().transform((v) => v || null),
  address: opt(300),
  emergency_contact_name: opt(120),
  emergency_contact_phone: opt(32),
  consent_marketing: z.boolean(),
  note: z.string().trim().max(4000),
});
export type ImportRow = z.infer<typeof ImportRow>;
export const ImportBatch = z.object({
  action: z.enum(['check', 'import']),
  rows: z.array(z.unknown()).min(1).max(250),
  /** Category given to every imported client, e.g. "Body Tune". */
  tag: z.string().trim().max(40).optional().transform((v) => v || null),
});

interface Existing { refs: Map<string, string>; emails: Map<string, string>; phones: Map<string, string> }

async function existingClients(): Promise<Existing> {
  const all = await db().list('customers', { limit: 20000 });
  const refs = new Map<string, string>();
  const emails = new Map<string, string>();
  const phones = new Map<string, string>();
  for (const c of all as Customer[]) {
    if (c.external_ref) refs.set(c.external_ref, c.full_name);
    if (c.email) emails.set(c.email.toLowerCase(), c.full_name);
    // Imported clients are matched by their import reference, not their phone: family members
    // in the old system often share one mobile and must each come across.
    if (c.external_ref) continue;
    const d = normalisePhoneDigits(digitsOnly(c.phone));
    if (d.length >= 8) phones.set(d, c.full_name);
  }
  return { refs, emails, phones };
}

export interface Match { external_ref: string; full_name: string; by: 'already imported' | 'email' | 'mobile' | 'no email or phone'; existing: string }

function matchOf(r: ImportRow, ex: Existing): Match | null {
  if (ex.refs.has(r.external_ref)) return { external_ref: r.external_ref, full_name: r.full_name, by: 'already imported', existing: ex.refs.get(r.external_ref)! };
  if (r.email && ex.emails.has(r.email)) return { external_ref: r.external_ref, full_name: r.full_name, by: 'email', existing: ex.emails.get(r.email)! };
  const d = normalisePhoneDigits(digitsOnly(r.phone));
  if (d.length >= 8 && ex.phones.has(d)) return { external_ref: r.external_ref, full_name: r.full_name, by: 'mobile', existing: ex.phones.get(d)! };
  return null;
}

function parseRows(raw: unknown[]): ImportRow[] {
  return raw.map((r, i) => {
    const v = ImportRow.safeParse(r);
    if (!v.success) throw new HttpError(422, `Row ${i + 1}: ${v.error.issues[0]?.path.join('.')} – ${v.error.issues[0]?.message}`);
    return v.data;
  });
}

/** Which rows would be skipped because the person is already in ASPARC. */
export async function checkImport(raw: unknown[]): Promise<{ matches: Match[] }> {
  const rows = parseRows(raw);
  const ex = await existingClients();
  return { matches: rows.map((r) => matchOf(r, ex)).filter((m): m is Match => !!m) };
}

/** Imports one batch: new clients plus their history note. */
export async function importBatch(raw: unknown[], actor: { id: string | null; name: string }, tag: string | null = null): Promise<{ imported: number; skipped: Match[] }> {
  const rows = parseRows(raw);
  const ex = await existingClients();
  const skipped: Match[] = [];
  const fresh: ImportRow[] = [];
  const seenEmail = new Set<string>();
  for (const r of rows) {
    const m = matchOf(r, ex);
    if (m) { skipped.push(m); continue; }
    // Every client needs an email or a phone (database rule customers_contactable).
    if (!r.email && !r.phone) { skipped.push({ external_ref: r.external_ref, full_name: r.full_name, by: 'no email or phone', existing: '' }); continue; }
    // The unique email rule also applies inside a batch.
    if (r.email && seenEmail.has(r.email)) r.email = null;
    if (r.email) seenEmail.add(r.email);
    fresh.push(r);
  }
  if (!fresh.length) return { imported: 0, skipped };
  const now = new Date().toISOString();
  const repo = db();
  const created = await repo.insertMany(
    'customers',
    fresh.map((r) => ({
      full_name: r.full_name,
      email: r.email,
      phone: r.phone,
      preferred_contact: null,
      is_guardian: false,
      consent_contact: true,
      consent_contact_at: now,
      consent_marketing: r.consent_marketing,
      consent_marketing_at: r.consent_marketing ? now : null,
      source: 'other' as const,
      date_of_birth: r.date_of_birth,
      address: r.address,
      emergency_contact_name: r.emergency_contact_name,
      emergency_contact_phone: r.emergency_contact_phone,
      external_ref: r.external_ref,
      tags: tag ? [tag] : [],
    })),
  );
  const byRef = new Map(created.map((c) => [c.external_ref, c.id]));
  const notes = fresh.filter((r) => r.note && byRef.has(r.external_ref)).map((r) => ({ customer_id: byRef.get(r.external_ref)!, author_id: actor.id, author_name: actor.name, body: r.note }));
  if (notes.length) await repo.insertMany('client_notes', notes);
  return { imported: created.length, skipped };
}
