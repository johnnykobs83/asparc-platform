import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { POST as enrolPOST, GET as academyGET } from '../app/api/academy/route';
import { POST as transferAction } from '../app/api/admin/bank-transfers/[id]/route';
import { GET as transfersGET } from '../app/api/admin/bank-transfers/route';
import { PUT as settingsPUT } from '../app/api/admin/bank-transfers/settings/route';
import { GET as revenueGET } from '../app/api/admin/revenue/route';
import { POST as payPOST } from '../app/api/pay/bank-transfer/route';
import { payUrl } from '../components/site/ui';
import { confirmAcademyPlace } from '../lib/academy/confirm';
import { db } from '../lib/db';
import { listServices } from '../lib/kb/service';
import { addDays, melbourneDate } from '../lib/time/melbourne';
import { adminCookie, ctx, freshDb, mockFetch, req, type FetchCall } from './helpers';

const RESEND = { RESEND_API_KEY: 're_test_key', RESEND_FROM: 'ASPARC <bookings@asparc.com.au>' };
/** Every email sent (freshDb puts the network back to 'refuse everything' before each test). */
const resend = () => Object.assign(mockFetch([[/POST https:\/\/api\.resend\.com\/emails/, () => ({ body: { id: 'email_1' } })]]), { restore() {} });
const mail = (c: FetchCall) => c.body as { to: string[]; subject: string; text: string };
const SIX_WEEK = 'individual-high-performance-6-week';
const SETTINGS = { enabled: true, payid: 'payments@asparc.com.au', account_name: 'ASPARC Pty Ltd', bsb: '', account_number: '', due_days: 3, card_too: true };

const saveSettings = async (body: Record<string, unknown>, role: 'owner' | 'manager' | 'staff' = 'owner') =>
  settingsPUT(req('/api/admin/bank-transfers/settings', { method: 'PUT', body, cookie: await adminCookie(role) }));
const switchOn = async (over: Record<string, unknown> = {}) => assert.equal((await saveSettings({ ...SETTINGS, ...over })).status, 200);
const payable = async (slug: string, over: Record<string, unknown> = {}) => {
  const s = (await listServices()).find((x) => x.slug === slug)!;
  return (await db().update('services', s.id, { availability: 'available', payment_link_url: 'https://buy.stripe.com/test_link', ...over }))!;
};
const startService = (body: Record<string, unknown>) => payPOST(req('/api/pay/bank-transfer', { body: { service_slug: SIX_WEEK, name: 'Sam Client', email: 'sam@example.com', phone: '0400 222 333', ...body } }));
const act = async (id: string, action: 'received' | 'cancel', role: 'owner' | 'manager' | 'staff' = 'manager') =>
  transferAction(req(`/api/admin/bank-transfers/${id}`, { body: { action }, cookie: await adminCookie(role) }), ctx(id));

const dobForAge = (age: number) => addDays(melbourneDate(), -(age * 365 + 120));
async function enrolAcademy() {
  const t = (await (await academyGET(req('/api/academy'))).json()) as { sessions: { id: string; group_key: string; weekday: number }[] };
  const session = t.sessions.find((s) => s.group_key === 'foundation' && s.weekday === 1)!;
  const r = await enrolPOST(
    req('/api/academy', {
      body: { parent_name: 'Pat Parent', email: 'pat@example.com', phone: '0400 123 456', athlete_name: 'Alex Athlete', athlete_dob: dobForAge(9), group_key: 'foundation', package: 'term_1x', session_ids: [session.id], guardian_consent: true },
    }),
  );
  assert.equal(r.status, 201);
  return (await r.json()) as { id: string; pay_url: string | null; bank_url: string | null; price_cents: number };
}

describe('Bank transfer / PayID for payments over $200', () => {
  beforeEach(() => freshDb(RESEND));

  it('is off until the owner adds a PayID; only the owner can set it up', async () => {
    await payable(SIX_WEEK);
    assert.equal((await startService({})).status, 409, 'off by default');
    assert.equal((await saveSettings(SETTINGS, 'manager')).status, 403);
    assert.equal((await saveSettings({ ...SETTINGS, payid: '' })).status, 422, 'cannot switch on without a PayID');
    assert.equal((await saveSettings({ ...SETTINGS, bsb: '063-000' })).status, 422, 'BSB needs the account number too');
    await switchOn();
    const g = (await (await transfersGET(req('/api/admin/bank-transfers', { cookie: await adminCookie('manager') }))).json()) as { live: boolean; settings: { payid: string } };
    assert.equal(g.live, true);
    assert.equal(g.settings.payid, 'payments@asparc.com.au');
  });

  it('sends anything over $200 to the pay page; $200 and under stays on card', async () => {
    const six = await payable(SIX_WEEK);
    assert.equal(payUrl(six), `/pay/${SIX_WEEK}`);
    assert.equal(payUrl({ ...six, price_cents: 20000 }), 'https://buy.stripe.com/test_link', 'exactly $200 is not over $200');
    const massage = await payable('remedial-massage-60', { price_status: 'approved', price_cents: 14500 });
    assert.equal(payUrl(massage), 'https://buy.stripe.com/test_link');
  });

  it('gives a service client a reference and PayID details, then records the payment when staff tick it off', async () => {
    await payable(SIX_WEEK);
    await switchOn();
    const calls = resend();
    try {
      assert.equal((await startService({ service_slug: 'remedial-massage-60' })).status, 404, 'under $200 – card only');
      const r = await startService({});
      assert.equal(r.status, 201);
      const { transfer } = (await r.json()) as { transfer: { reference: string; amount_cents: number; payid: string; account_name: string } };
      assert.match(transfer.reference, /^ASP-[A-HJKMNP-Z2-9]{6}$/);
      assert.equal(transfer.amount_cents, 77000);
      assert.equal(transfer.payid, 'payments@asparc.com.au');

      const details = calls.map(mail).find((m) => m.to[0] === 'sam@example.com')!;
      assert.ok(details.text.includes(transfer.reference) && details.text.includes('payments@asparc.com.au') && details.text.includes('$770'));
      assert.ok(await db().findOne('customers', { email: 'sam@example.com' }), 'the client is saved');
      assert.ok((await db().list('notifications')).some((n) => n.title.startsWith('Bank transfer on its way')));

      const row = (await db().findOne('bank_transfers', { reference: transfer.reference }))!;
      assert.equal((await act(row.id, 'received')).status, 200);
      const pay = (await db().findOne('payments', { provider_ref: transfer.reference }))!;
      assert.equal(pay.provider, 'bank_transfer');
      assert.equal(pay.status, 'succeeded');
      assert.equal(pay.amount_cents, 77000);
      assert.ok(calls.map(mail).some((m) => m.subject.startsWith('Payment received') && m.to[0] === 'sam@example.com'), 'receipt emailed');

      // Ticking it off twice records nothing extra.
      const again = (await (await act(row.id, 'received')).json()) as { already: boolean };
      assert.equal(again.already, true);
      assert.equal((await db().list('payments')).length, 1);

      // Revenue shows it even before Stripe is connected.
      const rev = (await (await revenueGET(req('/api/admin/revenue', { cookie: await adminCookie('manager') }))).json()) as { connected: boolean; totalCents: number };
      assert.equal(rev.connected, true);
      assert.equal(rev.totalCents, 77000);
    } finally {
      calls.restore();
    }
  });

  it('lets a parent pay an Academy term by bank transfer; ticking it off confirms the place', async () => {
    await switchOn();
    const calls = resend();
    try {
      const e = await enrolAcademy();
      assert.ok(e.price_cents > 20000);
      assert.equal(e.bank_url, `/pay/academy/${e.id}`);
      const email = calls.map(mail).find((m) => m.to[0] === 'pat@example.com')!;
      assert.ok(email.text.includes(`/pay/academy/${e.id}`), 'the enrolment email links to the pay page');

      const first = (await (await payPOST(req('/api/pay/bank-transfer', { body: { academy_enrolment_id: e.id } }))).json()) as { transfer: { reference: string } };
      const second = (await (await payPOST(req('/api/pay/bank-transfer', { body: { academy_enrolment_id: e.id } }))).json()) as { transfer: { reference: string } };
      assert.equal(first.transfer.reference, second.transfer.reference, 'one reference per enrolment');

      const row = (await db().findOne('bank_transfers', { reference: first.transfer.reference }))!;
      assert.equal((await act(row.id, 'received', 'staff')).status, 403, 'staff can’t record money');
      assert.equal((await act(row.id, 'received')).status, 200);
      const enrolment = (await db().get('academy_enrolments', e.id))!;
      assert.equal(enrolment.status, 'confirmed');
      assert.equal(enrolment.payment_ref, first.transfer.reference);
      assert.equal((await payPOST(req('/api/pay/bank-transfer', { body: { academy_enrolment_id: e.id } }))).status, 409, 'nothing more to pay');
    } finally {
      calls.restore();
    }
  });

  it('closes a waiting transfer if the parent pays by card instead, and can make big payments bank-transfer only', async () => {
    await switchOn({ card_too: false });
    const calls = resend();
    try {
      const e = await enrolAcademy();
      assert.equal(e.pay_url, null, 'card switched off for amounts over $200');
      assert.ok(e.bank_url);
      const { transfer } = (await (await payPOST(req('/api/pay/bank-transfer', { body: { academy_enrolment_id: e.id } }))).json()) as { transfer: { reference: string } };
      await confirmAcademyPlace(e.id, 'pi_card_123', new Date().toISOString());
      const row = (await db().findOne('bank_transfers', { reference: transfer.reference }))!;
      assert.equal(row.status, 'cancelled');
      assert.equal((await act(row.id, 'received')).status, 409, 'a cancelled transfer can’t be ticked off');
    } finally {
      calls.restore();
    }
  });
});
