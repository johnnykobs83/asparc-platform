import { randomInt } from 'node:crypto';
import { z } from 'zod';
import { confirmAcademyPlace } from '../academy/confirm';
import { GST_REGISTERED } from '../brand';
import { env } from '../config/env';
import { db } from '../db';
import type { BankTransfer, Customer, Service } from '../db/types';
import { HttpError } from '../http/respond';
import { emailLayout, escapeHtml as esc, sendEmail } from '../integrations/resend';
import { listKnowledge, listServices } from '../kb/service';
import { notify } from '../notifications/service';
import { formatMelbourne } from '../time/melbourne';

/**
 * Bank transfer / PayID for larger payments.
 *
 * Anything priced over $200 can be paid by bank transfer instead of card, so ASPARC pays no
 * card fees on it. The client is given a unique reference (ASP-XXXXXX) and the PayID details;
 * nothing is confirmed until a staff member sees the money in the bank and ticks it off,
 * which records the payment and, for an Academy enrolment, confirms the place.
 *
 * The PayID details live in knowledge_base "settings.bank_transfer" (private): Johnny types
 * them in himself under Dashboard → Revenue → Bank transfers.
 */

/** Bank transfer is offered for amounts OVER this ($200). */
export const BANK_TRANSFER_OVER_CENTS = 20000;
export const bankTransferEligible = (cents: number | null | undefined) => cents != null && cents > BANK_TRANSFER_OVER_CENTS;

export const BANK_SETTINGS_KEY = 'settings.bank_transfer';

const text = (max: number) => z.string().trim().max(max).default('');
export const BankSettingsInput = z
  .object({
    enabled: z.boolean(),
    /** The PayID clients pay to: an email, mobile number or ABN. */
    payid: text(120),
    /** The name the bank shows for that PayID / account – clients check it before paying. */
    account_name: text(120),
    /** Optional, for clients whose bank can't pay to a PayID. */
    bsb: z
      .string()
      .trim()
      .default('')
      .refine((v) => !v || /^\d{3}-?\d{3}$/.test(v), 'BSB is 6 digits, e.g. 063-000'),
    account_number: z
      .string()
      .trim()
      .default('')
      .refine((v) => !v || /^\d{5,10}$/.test(v.replace(/\s/g, '')), 'Account number is 5–10 digits'),
    /** Days the client has to pay before staff follow up. */
    due_days: z.number().int().min(1).max(14).default(3),
    /** Still offer card for amounts over $200 (as the second choice). Off = bank transfer only. */
    card_too: z.boolean().default(true),
  })
  .refine((s) => !s.enabled || (s.payid && s.account_name), { message: 'Add the PayID and account name before switching bank transfers on', path: ['payid'] })
  .refine((s) => !s.bsb === !s.account_number, { message: 'Enter both the BSB and account number, or neither', path: ['bsb'] });
export type BankSettings = z.output<typeof BankSettingsInput>;
const DEFAULTS: BankSettings = { enabled: false, payid: '', account_name: '', bsb: '', account_number: '', due_days: 3, card_too: true };

export async function getBankSettings(): Promise<BankSettings> {
  const item = (await listKnowledge()).find((k) => k.key === BANK_SETTINGS_KEY);
  const parsed = BankSettingsInput.safeParse({ ...DEFAULTS, ...(item?.data ?? {}) });
  return parsed.success ? parsed.data : DEFAULTS;
}

/** Bank transfer can be offered to clients right now. */
export const bankReady = (s: BankSettings) => s.enabled && !!s.payid && !!s.account_name;

export async function saveBankSettings(raw: unknown, actor: string): Promise<BankSettings> {
  const s = BankSettingsInput.parse(raw);
  const repo = db();
  const existing = await repo.findOne('knowledge_base', { key: BANK_SETTINGS_KEY });
  const row = { data: s as unknown as Record<string, unknown>, updated_by: actor, status: 'approved' as const };
  if (existing) await repo.update('knowledge_base', existing.id, row);
  else
    await repo.insert('knowledge_base', {
      key: BANK_SETTINGS_KEY,
      category: 'settings',
      title: 'Bank transfer / PayID',
      content: 'Bank transfer (PayID) details for payments over $200 (Dashboard → Revenue → Bank transfers). Shown to a client only when they choose to pay by bank transfer. Not used by the AI receptionist.',
      is_public: false,
      ...row,
    });
  return s;
}

/* ------------------------------------------------------------------ references */

const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no 0/O, 1/I/L – easy to read out and type
const newCode = () => `ASP-${Array.from({ length: 6 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('')}`;

async function uniqueReference(): Promise<string> {
  for (let i = 0; i < 8; i++) {
    const ref = newCode();
    if (!(await db().findOne('bank_transfers', { reference: ref }))) return ref;
  }
  throw new Error('Could not create a payment reference');
}

/* ------------------------------------------------------------------ what the client sees */

export interface TransferView {
  reference: string;
  amount_cents: number;
  description: string;
  status: BankTransfer['status'];
  due_at: string;
  due_text: string;
  payid: string;
  account_name: string;
  bsb: string | null;
  account_number: string | null;
}

export const dollars = (c: number) => `$${c % 100 ? (c / 100).toFixed(2) : (c / 100).toLocaleString('en-AU')}`;
const dueText = (iso: string) => formatMelbourne(iso, { weekday: 'long', day: 'numeric', month: 'long' }).replace(',', '');

function viewOf(t: BankTransfer, s: BankSettings): TransferView {
  return {
    reference: t.reference,
    amount_cents: t.amount_cents,
    description: t.description,
    status: t.status,
    due_at: t.due_at,
    due_text: dueText(t.due_at),
    payid: s.payid,
    account_name: s.account_name,
    bsb: s.bsb ? s.bsb.replace(/^(\d{3})-?(\d{3})$/, '$1-$2') : null,
    account_number: s.account_number ? s.account_number.replace(/\s/g, '') : null,
  };
}

/** Shown to the client or staff as is (the API turns it into a response with this status). */
export class PayError extends HttpError {}

/** A service that can be paid for online and is over $200. */
export const transferableService = (s: Service | null | undefined): s is Service =>
  !!s && s.is_public && s.availability === 'available' && s.price_status === 'approved' && bankTransferEligible(s.price_cents);

export const ServiceTransferInput = z.object({
  service_slug: z.string().trim().min(1).max(120),
  name: z.string().trim().min(2, 'Enter your name').max(160),
  email: z.string().trim().toLowerCase().email('Enter a valid email address').max(254),
  phone: z
    .string()
    .trim()
    .max(32)
    .refine((v) => !v || /^[+\d][\d\s()-]{5,}$/.test(v), 'Enter a valid phone number')
    .default(''),
  /** Spam trap – real people never fill it in. */
  website: z.string().max(200).optional(),
});

/** The client chose bank transfer for a service on the website (e.g. the 6-Week Program). */
export async function startServiceTransfer(raw: unknown): Promise<TransferView> {
  const v = ServiceTransferInput.parse(raw);
  if (v.website) throw new PayError(400, 'Something went wrong. Please try again.');
  const settings = await getBankSettings();
  if (!bankReady(settings)) throw new PayError(409, 'Bank transfer isn’t available right now. Please pay by card or contact us.');
  const service = (await listServices({ publicOnly: true })).find((s) => s.slug === v.service_slug);
  if (!transferableService(service)) throw new PayError(404, 'That service can’t be paid by bank transfer.');

  const customer = await upsertPayer(v.name, v.email, v.phone || null);
  const t = await createTransfer(settings, {
    service_id: service.id,
    service_slug: service.slug,
    customer_id: customer.id,
    payer_name: v.name,
    payer_email: v.email,
    payer_phone: v.phone || null,
    description: service.name.slice(0, 300),
    amount_cents: service.price_cents!,
  });
  return viewOf(t, settings);
}

/** The parent chose bank transfer for an Academy enrolment. One reference per enrolment – asking again shows the same one. */
export async function startAcademyTransfer(enrolmentId: string): Promise<TransferView> {
  if (!/^[0-9a-f-]{36}$/i.test(enrolmentId)) throw new PayError(404, 'Enrolment not found');
  const settings = await getBankSettings();
  if (!bankReady(settings)) throw new PayError(409, 'Bank transfer isn’t available right now. Please pay by card or contact us.');
  const repo = db();
  const e = await repo.get('academy_enrolments', enrolmentId).catch(() => null);
  if (!e) throw new PayError(404, 'Enrolment not found');
  if (e.paid_at || e.status === 'confirmed') throw new PayError(409, 'This enrolment is already paid – nothing more to pay.');
  if (e.status !== 'awaiting_payment') throw new PayError(409, 'This enrolment isn’t waiting for payment. We’ll be in touch.');
  if (!bankTransferEligible(e.price_cents)) throw new PayError(409, 'Bank transfer is for amounts over $200. Please pay by card.');

  const existing = (await repo.list('bank_transfers', { eq: { academy_enrolment_id: e.id, status: 'awaiting' }, limit: 1 }))[0];
  if (existing) return viewOf(existing, settings);

  const parent = await repo.get('customers', e.customer_id).catch(() => null);
  const t = await createTransfer(settings, {
    academy_enrolment_id: e.id,
    customer_id: e.customer_id,
    payer_name: parent?.full_name ?? 'Academy parent',
    payer_email: parent?.email ?? null,
    payer_phone: parent?.phone ?? null,
    description: `Football Performance Academy – ${e.athlete_name}`.slice(0, 300),
    amount_cents: e.price_cents!,
  });
  return viewOf(t, settings);
}

/**
 * The pay page for an Academy enrolment the parent could pay by bank transfer (the link goes in the
 * enrolment email), and whether card is still offered beside it.
 */
export async function academyTransferUrl(enrolment: { id: string; price_cents: number | null; status: string }): Promise<{ url: string; card_too: boolean } | null> {
  if (enrolment.status !== 'awaiting_payment' || !bankTransferEligible(enrolment.price_cents)) return null;
  const s = await getBankSettings();
  return bankReady(s) ? { url: `${env.siteUrl}/pay/academy/${enrolment.id}`, card_too: s.card_too } : null;
}

async function createTransfer(settings: BankSettings, fields: Partial<BankTransfer> & Pick<BankTransfer, 'payer_name' | 'description' | 'amount_cents'>): Promise<BankTransfer> {
  const repo = db();
  const t = await repo.insert('bank_transfers', {
    ...fields,
    reference: await uniqueReference(),
    status: 'awaiting',
    due_at: new Date(Date.now() + settings.due_days * 86400_000).toISOString(),
  } as Partial<BankTransfer> as BankTransfer);

  await notify({
    type: 'payment_confirmation',
    title: `Bank transfer on its way: ${dollars(t.amount_cents)} – ${t.description}`,
    body: `${t.payer_name}${t.payer_email ? ` (${t.payer_email})` : ''} chose to pay by bank transfer / PayID. Reference ${t.reference}, due by ${dueText(t.due_at)}.\nWhen it shows in the bank, tick it off under Revenue → Bank transfers. Nothing is confirmed until then.`,
    linkPath: '/admin/revenue',
  }).catch((e) => console.error('[bank-transfer] notify failed', e));

  if (t.payer_email) await emailInstructions(t, settings).catch((e) => console.error('[bank-transfer] email failed', e));
  return t;
}

async function upsertPayer(name: string, email: string, phone: string | null): Promise<Customer> {
  const repo = db();
  const existing = await repo.findOne('customers', { email });
  if (existing) return existing.phone || !phone ? existing : (await repo.update('customers', existing.id, { phone }))!;
  const now = new Date().toISOString();
  return repo.insert('customers', {
    full_name: name,
    email,
    phone,
    preferred_contact: 'email',
    consent_contact: true,
    consent_contact_at: now,
    source: 'booking_form',
  } as Partial<Customer> as Customer);
}

/* ------------------------------------------------------------------ emails */

function detailLines(v: TransferView): [string, string][] {
  return [
    ['Amount', dollars(v.amount_cents)],
    ['PayID', v.payid],
    ['Account name', v.account_name],
    ...(v.bsb && v.account_number ? ([['BSB', v.bsb], ['Account number', v.account_number]] as [string, string][]) : []),
    ['Reference', v.reference],
  ];
}

async function emailInstructions(t: BankTransfer, s: BankSettings) {
  const v = viewOf(t, s);
  const first = t.payer_name.split(/\s+/)[0];
  const lines = detailLines(v);
  const intro = `Thanks for choosing to pay by bank transfer for ${t.description}. Please pay by ${v.due_text} using the details below.`;
  const ref = `Put ${v.reference} in the transfer description so we can match your payment.`;
  const after = 'We’ll confirm by email as soon as it reaches our account (PayID payments usually arrive within minutes; other transfers can take 1–2 business days).';
  await sendEmail({
    to: [t.payer_email!],
    subject: `Payment details – ${t.description} (${v.reference})`,
    text: `Hi ${first},\n\n${intro}\n\n${lines.map(([k, val]) => `${k}: ${val}`).join('\n')}\n\n${ref}\n\n${after}\n\nASPARC`,
    html: emailLayout(
      'Your payment details',
      `<p>Hi ${esc(first)},</p><p>${esc(intro)}</p><table role="presentation" style="border-collapse:collapse;margin:16px 0">${lines
        .map(([k, val]) => `<tr><td style="padding:4px 16px 4px 0;color:#5b6472">${esc(k)}</td><td style="padding:4px 0;font-weight:600">${esc(val)}</td></tr>`)
        .join('')}</table><p><strong>${esc(ref)}</strong></p><p>${esc(after)}</p>`,
      undefined,
      { preheader: `${dollars(t.amount_cents)} by PayID – reference ${v.reference}` },
    ),
    entityType: 'bank_transfer',
    entityId: t.id,
  });
}

async function emailReceipt(t: BankTransfer, academy: boolean) {
  if (!t.payer_email) return;
  const first = t.payer_name.split(/\s+/)[0];
  const body = `We’ve received your bank transfer of ${dollars(t.amount_cents)} for ${t.description} (reference ${t.reference}).${academy ? ' The Academy place is now confirmed.' : ' We’ll be in touch to lock in your first session if we haven’t already.'}`;
  await sendEmail({
    to: [t.payer_email],
    subject: `Payment received – ${t.description}`,
    text: `Hi ${first},\n\n${body}\n\nThank you,\nASPARC`,
    html: emailLayout('Payment received', `<p>Hi ${esc(first)},</p><p>${esc(body)}</p><p>Thank you,<br>ASPARC</p>`),
    entityType: 'bank_transfer',
    entityId: t.id,
  });
}

/* ------------------------------------------------------------------ staff */

export async function listTransfers() {
  const rows = await db().list('bank_transfers', { orderBy: 'created_at', ascending: false, limit: 300 });
  const now = Date.now();
  return rows.map((t) => ({ ...t, overdue: t.status === 'awaiting' && Date.parse(t.due_at) < now }));
}

/**
 * Staff saw the money in the bank: record the payment, confirm an Academy place, and email the
 * client a receipt. Ticking off the same transfer twice changes nothing.
 */
export async function markReceived(id: string, actor: string) {
  const repo = db();
  const t = await repo.get('bank_transfers', id).catch(() => null);
  if (!t) throw new PayError(404, 'Bank transfer not found');
  if (t.status === 'received') return { transfer: t, already: true };
  if (t.status === 'cancelled') throw new PayError(409, 'This transfer was cancelled. Ask the client to choose a payment option again if they still want to pay.');

  const now = new Date().toISOString();
  const payment =
    (await repo.findOne('payments', { provider_ref: t.reference })) ??
    (await repo.insert('payments', {
      customer_id: t.customer_id,
      provider: 'bank_transfer',
      provider_ref: t.reference,
      description: `${t.description} (bank transfer)`,
      amount_cents: t.amount_cents,
      currency: 'aud',
      status: 'succeeded',
      paid_at: now,
      service_slug: t.service_slug,
      tax_cents: GST_REGISTERED ? Math.round(t.amount_cents / 11) : null,
      refunded_cents: 0,
    }));
  const done = (await repo.update('bank_transfers', t.id, { status: 'received', received_at: now, received_by: actor.slice(0, 200), payment_id: payment.id }))!;
  const academy = t.academy_enrolment_id ? await confirmAcademyPlace(t.academy_enrolment_id, t.reference, now) : null;
  await emailReceipt(done, !!academy).catch((e) => console.error('[bank-transfer] receipt failed', e));
  return { transfer: done, already: false, academy_confirmed: !!academy };
}

export async function cancelTransfer(id: string, note: string | null) {
  const repo = db();
  const t = await repo.get('bank_transfers', id).catch(() => null);
  if (!t) throw new PayError(404, 'Bank transfer not found');
  if (t.status === 'received') throw new PayError(409, 'This transfer is already marked as received.');
  return (await repo.update('bank_transfers', t.id, { status: 'cancelled', note: note?.slice(0, 300) || 'Cancelled by staff' }))!;
}
