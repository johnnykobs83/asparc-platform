'use client';

import { useEffect, useState } from 'react';
import { ApiError, api, fmtDate, fmtMoney, useApi } from '../api';
import { Badge, Button, Drawer, ErrorNote, Loading, Notice, Panel, useToast } from '../ui';

interface Settings {
  enabled: boolean;
  payid: string;
  account_name: string;
  bsb: string;
  account_number: string;
  due_days: number;
  card_too: boolean;
}
interface Transfer {
  id: string;
  reference: string;
  payer_name: string;
  payer_email: string | null;
  payer_phone: string | null;
  description: string;
  amount_cents: number;
  status: 'awaiting' | 'received' | 'cancelled';
  due_at: string;
  received_at: string | null;
  received_by: string | null;
  academy_enrolment_id: string | null;
  note: string | null;
  created_at: string;
  overdue: boolean;
}
interface Data {
  ready: boolean;
  live: boolean;
  over_cents: number;
  settings: Settings;
  transfers: Transfer[];
}

/**
 * Bank transfers / PayID (payments over $200, no card fees). Clients get a reference; when the
 * money shows in the bank, tick it off here – that records the payment, confirms an Academy
 * place and emails the client a receipt. Owners set the PayID details.
 */
export function BankTransfersPanel({ canSetUp, onPaid }: { canSetUp: boolean; onPaid: () => void }) {
  const { data, error, loading, reload } = useApi<Data>('/api/admin/bank-transfers');
  const [setup, setSetup] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const { toast, toastNode } = useToast();

  async function received(t: Transfer) {
    if (!window.confirm(`Have you checked the bank? Mark ${fmtMoney(t.amount_cents)} from ${t.payer_name} (reference ${t.reference}) as received?\n\nThis records the payment${t.academy_enrolment_id ? ', confirms the Academy place' : ''} and emails ${t.payer_email ?? 'the client'} a receipt.`)) return;
    setBusy(t.id);
    try {
      const r = await api<{ already: boolean; academy_confirmed?: boolean }>(`/api/admin/bank-transfers/${t.id}`, { body: { action: 'received' } });
      toast(r.already ? 'Already marked as received' : r.academy_confirmed ? 'Payment recorded – Academy place confirmed' : 'Payment recorded');
      await reload();
      onPaid();
    } catch (e) {
      toast(e instanceof ApiError ? e.message : 'Could not update', 'err');
    } finally {
      setBusy(null);
    }
  }
  async function cancel(t: Transfer) {
    const note = window.prompt(`Cancel ${t.reference} (${t.payer_name}, ${fmtMoney(t.amount_cents)})? Optional note:`, 'Client changed their mind');
    if (note === null) return;
    setBusy(t.id);
    try {
      await api(`/api/admin/bank-transfers/${t.id}`, { body: { action: 'cancel', note } });
      toast('Cancelled');
      await reload();
    } catch (e) {
      toast(e instanceof ApiError ? e.message : 'Could not update', 'err');
    } finally {
      setBusy(null);
    }
  }

  const waiting = data?.transfers.filter((t) => t.status === 'awaiting') ?? [];
  const others = data?.transfers.filter((t) => t.status !== 'awaiting') ?? [];
  const waitingTotal = waiting.reduce((s, t) => s + t.amount_cents, 0);

  return (
    <Panel
      title={
        <span className="flex items-center gap-2">
          Bank transfers (PayID) {data && <Badge tone={data.live ? 'green' : 'amber'}>{data.live ? 'On' : 'Off'}</Badge>}
        </span>
      }
      actions={canSetUp && data?.ready && <Button size="sm" variant="secondary" onClick={() => setSetup(true)}>{data.live ? 'PayID details' : 'Set up'}</Button>}
    >
      {toastNode}
      {error && <ErrorNote message={error} />}
      {loading && !data && <Loading />}
      {data && !data.ready && <Notice tone="warn">Bank transfers need a one-off database update before they can be used. Ask Claude to apply the bank transfer migration.</Notice>}
      {data?.ready && (
        <div className="space-y-4">
          {!data.live && (
            <Notice>
              Bank transfer is off, so everything is paid by card. Once it’s on, anything over {fmtMoney(data.over_cents)} (Academy terms, the 6-Week Program) offers bank transfer / PayID first, with no card fees.
              {canSetUp ? ' Click Set up to add your PayID.' : ' The owner can switch it on.'}
            </Notice>
          )}
          {data.live && (
            <p className="text-sm text-muted">
              Anything over {fmtMoney(data.over_cents)} offers PayID {data.settings.card_too ? 'first, with card as the other option' : 'only (card is switched off for those amounts)'}. When a transfer shows in the bank, match the reference and tick it off – that records the payment, confirms Academy places and emails a receipt.
            </p>
          )}

          <div>
            <h3 className="mb-2 text-sm font-semibold">
              Waiting for payment{waiting.length > 0 && <span className="font-normal text-muted"> · {waiting.length} · {fmtMoney(waitingTotal)}</span>}
            </h3>
            {waiting.length === 0 ? (
              <p className="text-sm text-muted">Nothing waiting.</p>
            ) : (
              <ul className="divide-y divide-line rounded-xl border border-line">
                {waiting.map((t) => (
                  <li key={t.id} className="flex flex-col gap-2 p-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-sm font-semibold text-royal">{t.reference}</span>
                        <span className="font-semibold">{fmtMoney(t.amount_cents)}</span>
                        {t.overdue ? <Badge tone="red">Overdue</Badge> : <Badge tone="amber">Due {fmtDate(t.due_at, false)}</Badge>}
                      </div>
                      <p className="mt-0.5 text-sm">
                        {t.payer_name} · {t.description}
                      </p>
                      <p className="text-xs text-muted">
                        {[t.payer_email, t.payer_phone].filter(Boolean).join(' · ')} · chosen {fmtDate(t.created_at)}
                      </p>
                    </div>
                    <div className="flex shrink-0 gap-2">
                      <Button size="sm" disabled={busy === t.id} onClick={() => received(t)}>Mark received</Button>
                      <Button size="sm" variant="secondary" disabled={busy === t.id} onClick={() => cancel(t)}>Cancel</Button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {others.length > 0 && (
            <div>
              <button type="button" className="text-sm font-medium text-royal underline underline-offset-2" onClick={() => setShowAll(!showAll)}>
                {showAll ? 'Hide' : 'Show'} received and cancelled ({others.length})
              </button>
              {showAll && (
                <ul className="mt-2 divide-y divide-line rounded-xl border border-line">
                  {others.map((t) => (
                    <li key={t.id} className="flex flex-wrap items-center gap-2 p-3 text-sm">
                      <span className="font-mono font-semibold">{t.reference}</span>
                      <span>{fmtMoney(t.amount_cents)}</span>
                      <Badge tone={t.status === 'received' ? 'green' : 'neutral'}>{t.status === 'received' ? 'Received' : 'Cancelled'}</Badge>
                      <span className="text-muted">
                        {t.payer_name} · {t.description}
                        {t.status === 'received' ? ` · ${fmtDate(t.received_at)}${t.received_by ? ` by ${t.received_by}` : ''}` : t.note ? ` · ${t.note}` : ''}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      )}
      {data && canSetUp && <SetupDrawer open={setup} initial={data.settings} onClose={() => setSetup(false)} onSaved={async () => { setSetup(false); toast('Saved'); await reload(); }} />}
    </Panel>
  );
}

function SetupDrawer({ open, initial, onClose, onSaved }: { open: boolean; initial: Settings; onClose: () => void; onSaved: () => void }) {
  const [s, setS] = useState<Settings>(initial);
  const [err, setErr] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (open) {
      setS(initial);
      setErr(null);
    }
  }, [open, initial]);

  async function save() {
    setSaving(true);
    setErr(null);
    try {
      await api('/api/admin/bank-transfers/settings', { method: 'PUT', body: s });
      onSaved();
    } catch (e) {
      const fields = e instanceof ApiError ? e.fields : undefined;
      setErr(fields && Object.keys(fields).length ? Object.values(fields).join(' ') : e instanceof ApiError ? e.message : 'Could not save');
    } finally {
      setSaving(false);
    }
  }
  const input = 'mt-1 w-full rounded-md border border-line px-3 py-2 text-sm focus:border-royal focus:outline-none';
  return (
    <Drawer open={open} onClose={onClose} title="Bank transfer / PayID">
      <div className="space-y-4">
        <p className="text-sm text-muted">
          These are the details clients pay to. They’re only shown to someone who chooses bank transfer for a payment over $200. Double-check them – money sent to the wrong PayID is hard to get back.
        </p>
        <label className="block text-sm font-medium">
          PayID
          <input className={input} value={s.payid} onChange={(e) => setS({ ...s, payid: e.target.value })} placeholder="e.g. payments@asparc.com.au, mobile number or ABN" />
          <span className="mt-1 block text-xs font-normal text-muted">Set this up in your business banking app first (PayID → register).</span>
        </label>
        <label className="block text-sm font-medium">
          Account name
          <input className={input} value={s.account_name} onChange={(e) => setS({ ...s, account_name: e.target.value })} placeholder="The name your bank shows for that PayID" />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="block text-sm font-medium">
            BSB <span className="font-normal text-muted">(optional)</span>
            <input className={input} inputMode="numeric" value={s.bsb} onChange={(e) => setS({ ...s, bsb: e.target.value })} />
          </label>
          <label className="block text-sm font-medium">
            Account number <span className="font-normal text-muted">(optional)</span>
            <input className={input} inputMode="numeric" value={s.account_number} onChange={(e) => setS({ ...s, account_number: e.target.value })} />
          </label>
        </div>
        <p className="-mt-2 text-xs text-muted">Only needed for clients whose bank can’t pay to a PayID.</p>
        <label className="block text-sm font-medium">
          Days to pay
          <input className={input} type="number" min={1} max={14} value={s.due_days} onChange={(e) => setS({ ...s, due_days: Math.max(1, Math.min(14, Number(e.target.value) || 3)) })} />
          <span className="mt-1 block text-xs font-normal text-muted">After this, the transfer shows as overdue so you can follow up.</span>
        </label>
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-1" checked={s.card_too} onChange={(e) => setS({ ...s, card_too: e.target.checked })} />
          <span>
            Still offer card for payments over $200
            <span className="block text-xs text-muted">Untick to make those bank transfer only. Payments of $200 and under always stay on card.</span>
          </span>
        </label>
        <label className="flex items-start gap-2 text-sm font-medium">
          <input type="checkbox" className="mt-1" checked={s.enabled} onChange={(e) => setS({ ...s, enabled: e.target.checked })} />
          <span>Offer bank transfer to clients</span>
        </label>
        {err && <ErrorNote message={err} />}
        <div className="flex gap-2">
          <Button onClick={save} disabled={saving}>{saving ? 'Saving…' : 'Save'}</Button>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
        </div>
      </div>
    </Drawer>
  );
}
