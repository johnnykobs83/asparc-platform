import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { PayChoice } from '@/components/site/PayChoice';
import { Section } from '@/components/site/ui';
import { academyCardUrl } from '@/lib/academy/service';
import { db } from '@/lib/db';
import { bankReady, bankTransferEligible, getBankSettings } from '@/lib/payments/bank-transfer';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Pay for your Academy place', robots: { index: false, follow: false }, referrer: 'no-referrer' };

const money = (c: number) => `$${c % 100 ? (c / 100).toFixed(2) : (c / 100).toLocaleString('en-AU')}`;

/** Opened from the enrolment email or the enrolment form: bank transfer / PayID or card. */
export default async function PayAcademyPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const e = await db().get('academy_enrolments', id).catch(() => null);
  if (!e) notFound();
  const settings = await getBankSettings();

  let body: React.ReactNode;
  if (e.paid_at || e.status === 'confirmed') body = <p className="card p-6">This enrolment is paid and {e.athlete_name}’s place is confirmed. Nothing more to pay – see you at training!</p>;
  else if (e.status !== 'awaiting_payment' || e.price_cents == null) body = <p className="card p-6">This enrolment isn’t waiting for payment. If you have a question, <Link href="/contact" className="text-royal underline">contact us</Link>.</p>;
  else {
    const card = await academyCardUrl(e);
    const bank = bankReady(settings) && bankTransferEligible(e.price_cents);
    body = bank ? (
      <PayChoice mode="academy" enrolmentId={e.id} amountCents={e.price_cents} cardUrl={settings.card_too ? card : null} />
    ) : card ? (
      <a href={card} className="btn-primary">Pay {money(e.price_cents)} and confirm the place</a>
    ) : (
      <p className="card p-6">We’ll send you the payment details shortly to confirm the place.</p>
    );
  }
  return (
    <Section tone="mist" className="!py-12 sm:!py-16">
      <div className="mx-auto max-w-5xl">
        <p className="eyebrow mb-3 text-royal">Football Performance Academy</p>
        <h1 className="text-balance text-4xl uppercase leading-[0.95] sm:text-5xl">Pay for {e.athlete_name}’s place</h1>
        {e.price_cents != null && <p className="mb-8 mt-3 text-lg">{money(e.price_cents)}</p>}
        {body}
      </div>
    </Section>
  );
}
