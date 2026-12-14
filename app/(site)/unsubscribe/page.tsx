import type { Metadata } from 'next';
import Link from 'next/link';
import { Section } from '@/components/site/ui';
import { verifyUnsubscribeToken } from '@/lib/marketing/unsubscribe';

export const metadata: Metadata = { title: 'Unsubscribe', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

const WHAT = { marketing: 'ASPARC news emails', reviews: 'review requests after your visits' } as const;

/** Unsubscribe page: shows a button rather than acting on page load, so email link scanners can't unsubscribe anyone. */
export default async function UnsubscribePage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const q = await searchParams;
  const done = q.done === 'marketing' || q.done === 'reviews' ? q.done : null;
  const t = q.t ?? '';
  const token = t && t !== 'test' && t !== 'preview' ? verifyUnsubscribeToken(t) : null;

  let title: string;
  let body: React.ReactNode;
  if (done) {
    title = 'You’re unsubscribed';
    body = <p>You won’t receive any more {WHAT[done]}. We’ll still contact you about bookings or enquiries you make. Changed your mind? Tick the news box next time you book or <Link href="/contact" className="text-royal underline">contact us</Link>.</p>;
  } else if (t === 'test' || t === 'preview') {
    title = 'This was a test email';
    body = <p>Unsubscribe links in test and preview emails don’t change anything. In the real email, this link unsubscribes the person it was sent to.</p>;
  } else if (token) {
    title = 'Unsubscribe';
    body = (
      <form method="post" action="/api/unsubscribe" className="grid gap-4">
        <p>Stop sending me {WHAT[token.kind]}?</p>
        <input type="hidden" name="t" value={t} />
        <div><button type="submit" className="btn-primary">Unsubscribe</button></div>
      </form>
    );
  } else {
    title = 'This link isn’t valid';
    body = <p>The unsubscribe link looks incomplete. Please use the link from the email again, or reply to the email and we’ll take you off the list.</p>;
  }
  return (
    <Section tone="mist">
      <div className="card mx-auto max-w-xl p-6 sm:p-8">
        <h1 className="font-display text-3xl font-extrabold uppercase">{title}</h1>
        <div className="mt-4 text-[15px]">{body}</div>
      </div>
    </Section>
  );
}
