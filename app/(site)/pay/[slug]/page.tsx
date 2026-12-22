import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { PayChoice } from '@/components/site/PayChoice';
import { Section } from '@/components/site/ui';
import { listServices } from '@/lib/kb/service';
import { bankReady, getBankSettings, transferableService } from '@/lib/payments/bank-transfer';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Pay', robots: { index: false, follow: false } };

const money = (c: number) => `$${c % 100 ? (c / 100).toFixed(2) : (c / 100).toLocaleString('en-AU')}`;

/** Paying for a service over $200: bank transfer / PayID (no card fees) or card. */
export default async function PayServicePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const service = (await listServices({ publicOnly: true })).find((s) => s.slug === slug);
  if (!service) notFound();
  const settings = await getBankSettings();
  // Not over $200, or bank transfer not set up yet: straight to card, as before.
  if (!transferableService(service) || !bankReady(settings)) {
    if (service.payment_link_url && service.price_status === 'approved' && service.availability === 'available') redirect(service.payment_link_url);
    notFound();
  }
  return (
    <Section tone="mist" className="!py-12 sm:!py-16">
      <div className="mx-auto max-w-5xl">
        <p className="eyebrow mb-3 text-royal">Payment</p>
        <h1 className="text-balance text-4xl uppercase leading-[0.95] sm:text-5xl">{service.name}</h1>
        <p className="mb-8 mt-3 text-lg">
          {money(service.price_cents!)}
          {service.price_unit ? <span className="text-muted"> · {service.price_unit}</span> : null}
        </p>
        <PayChoice mode="service" serviceSlug={service.slug} amountCents={service.price_cents!} cardUrl={settings.card_too ? service.payment_link_url : null} />
      </div>
    </Section>
  );
}
