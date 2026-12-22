'use client';

import { useState, type ReactNode } from 'react';

export interface TransferView {
  reference: string;
  amount_cents: number;
  description: string;
  status: 'awaiting' | 'received' | 'cancelled';
  due_text: string;
  payid: string;
  account_name: string;
  bsb: string | null;
  account_number: string | null;
}

const money = (c: number) => `$${c % 100 ? (c / 100).toFixed(2) : (c / 100).toLocaleString('en-AU')}`;

/**
 * Pay by bank transfer / PayID (no card fees) or by card. For a service the client gives their
 * name and email first; for an Academy enrolment we already have them.
 */
export function PayChoice({ mode, serviceSlug, enrolmentId, amountCents, cardUrl }: { mode: 'service' | 'academy'; serviceSlug?: string; enrolmentId?: string; amountCents: number; cardUrl: string | null }) {
  const [f, setF] = useState({ name: '', email: '', phone: '', website: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [topError, setTopError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [transfer, setTransfer] = useState<TransferView | null>(null);

  async function start(e?: React.FormEvent) {
    e?.preventDefault();
    setSending(true);
    setErrors({});
    setTopError(null);
    try {
      const r = await fetch('/api/pay/bank-transfer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(mode === 'academy' ? { academy_enrolment_id: enrolmentId } : { service_slug: serviceSlug, ...f, website: f.website || undefined }),
      });
      const body = (await r.json().catch(() => ({}))) as { transfer?: TransferView; error?: string; fields?: Record<string, string> };
      if (!r.ok || !body.transfer) {
        setErrors(body.fields ?? {});
        setTopError(body.fields && Object.keys(body.fields).length ? 'Please check the answers marked in red.' : body.error ?? 'Something went wrong. Please try again.');
        return;
      }
      setTransfer(body.transfer);
      requestAnimationFrame(() => document.getElementById('pay-details')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
    } catch {
      setTopError('Couldn’t reach ASPARC. Check your connection and try again.');
    } finally {
      setSending(false);
    }
  }

  if (transfer) return <TransferDetails t={transfer} />;

  return (
    <div className="grid gap-6 lg:grid-cols-5">
      <div className="card p-6 sm:p-8 lg:col-span-3">
        <p className="eyebrow mb-2 text-royal">Recommended</p>
        <h2 className="text-2xl uppercase">Bank transfer (PayID)</h2>
        <p className="mt-2 text-muted">
          Pay {money(amountCents)} straight from your banking app. You’ll get our PayID and a reference to use – PayID payments usually arrive within minutes.
        </p>
        <form onSubmit={start} noValidate className="mt-5 space-y-4">
          <div className="hidden" aria-hidden="true">
            <label>
              Website <input tabIndex={-1} autoComplete="off" value={f.website} onChange={(e) => setF({ ...f, website: e.target.value })} />
            </label>
          </div>
          {mode === 'service' && (
            <div className="grid gap-4 sm:grid-cols-2">
              <Field id="name" label="Your name" required error={errors.name}>
                <input id="name" className="field" autoComplete="name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
              </Field>
              <Field id="email" label="Email" required error={errors.email} hint="We email you the payment details and a receipt.">
                <input id="email" type="email" className="field" autoComplete="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />
              </Field>
              <Field id="phone" label="Mobile" error={errors.phone}>
                <input id="phone" type="tel" className="field" autoComplete="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} />
              </Field>
            </div>
          )}
          {topError && (
            <p role="alert" className="text-sm font-medium text-danger">
              {topError}
            </p>
          )}
          <button type="submit" className="btn-primary" disabled={sending}>
            {sending ? 'Getting your details…' : 'Show me the payment details'}
          </button>
        </form>
      </div>
      {cardUrl && (
        <div className="card p-6 sm:p-8 lg:col-span-2">
          <h2 className="text-2xl uppercase">Card</h2>
          <p className="mt-2 text-muted">Pay by card, Apple Pay or Google Pay on Stripe’s secure checkout.</p>
          <a href={cardUrl} className="btn-outline-dark mt-5 inline-block">
            Pay {money(amountCents)} by card
          </a>
        </div>
      )}
    </div>
  );
}

function TransferDetails({ t }: { t: TransferView }) {
  const [copied, setCopied] = useState<string | null>(null);
  const rows: [string, string][] = [
    ['Amount', money(t.amount_cents)],
    ['PayID', t.payid],
    ['Account name', t.account_name],
    ...(t.bsb && t.account_number ? ([['BSB', t.bsb], ['Account number', t.account_number]] as [string, string][]) : []),
    ['Reference', t.reference],
  ];
  async function copy(k: string, v: string) {
    try {
      await navigator.clipboard.writeText(k === 'Amount' ? (t.amount_cents / 100).toFixed(2) : v);
      setCopied(k);
      setTimeout(() => setCopied(null), 1500);
    } catch {
      /* clipboard blocked – the value is still on screen */
    }
  }
  return (
    <div id="pay-details" className="card mx-auto max-w-2xl p-6 sm:p-8">
      <p className="eyebrow mb-2 text-royal">Bank transfer</p>
      <h2 className="text-2xl uppercase">Your payment details</h2>
      <p className="mt-2">
        For <strong>{t.description}</strong>. Please pay by <strong>{t.due_text}</strong>.
      </p>
      <dl className="mt-5 divide-y divide-line rounded-xl border border-line">
        {rows.map(([k, v]) => (
          <div key={k} className="flex items-center justify-between gap-3 px-4 py-3">
            <dt className="text-sm text-muted">{k}</dt>
            <dd className="flex items-center gap-3 text-right font-semibold">
              <span className={k === 'Reference' ? 'font-mono text-lg tracking-wider text-royal' : ''}>{v}</span>
              <button type="button" onClick={() => copy(k, v)} className="text-xs font-medium text-royal underline underline-offset-2" aria-label={`Copy ${k}`}>
                {copied === k ? 'Copied' : 'Copy'}
              </button>
            </dd>
          </div>
        ))}
      </dl>
      <p className="mt-5 font-semibold">Put {t.reference} in the transfer description so we can match your payment.</p>
      <p className="mt-2 text-sm text-muted">We’ve emailed you these details too. Once the money reaches our account we’ll confirm by email – you don’t need to send a receipt.</p>
    </div>
  );
}

function Field({ id, label, required, error, hint, children }: { id: string; label: string; required?: boolean; error?: string; hint?: string; children: ReactNode }) {
  return (
    <div data-error={error ? 'true' : undefined}>
      <label htmlFor={id} className="field-label">
        {label} {required && <span className="text-danger" aria-hidden="true">*</span>}
      </label>
      {children}
      {hint && !error && <p className="mt-1 text-xs text-muted">{hint}</p>}
      {error && <p className="mt-1 text-xs font-medium text-danger">{error}</p>}
    </div>
  );
}
