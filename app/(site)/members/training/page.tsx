import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Section } from '@/components/site/ui';
import { TrainingApp } from '@/components/training/TrainingApp';
import { memberFromCookie } from '@/lib/members/service';
import { MEMBER_COOKIE } from '@/lib/members/session';
import { isMissingTrainingTable } from '@/lib/training/library';
import { memberTraining } from '@/lib/training/member';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'My Training', robots: { index: false, follow: false } };

/** Training IQ for clients: their program, today's session with pictures, logging, activity and progress. */
export default async function MyTraining() {
  const member = await memberFromCookie((await cookies()).get(MEMBER_COOKIE)?.value);
  if (!member) redirect('/members/login?next=/members/training');

  let body: React.ReactNode;
  if (!member.access_training || !member.customer_id) {
    body = (
      <div className="card p-6">
        <h2 className="text-2xl uppercase">Training IQ isn’t switched on</h2>
        <p className="mt-2 text-muted">Your account doesn’t include Training IQ yet. Ask your ASPARC coach to switch it on, and your program will appear here.</p>
      </div>
    );
  } else {
    try {
      body = <TrainingApp initial={await memberTraining({ ...member, customer_id: member.customer_id })} />;
    } catch (e) {
      if (!isMissingTrainingTable(e)) throw e;
      body = <div className="card p-6"><p className="text-muted">Training IQ is being set up. Check back soon.</p></div>;
    }
  }

  return (
    <>
      <Section tone="dark" className="!py-8 sm:!py-10">
        <div className="flex items-end justify-between gap-4">
          <div>
            <p className="eyebrow mb-2"><Link href="/members" className="hover:underline">ASPARC Members</Link> · Training IQ</p>
            <h1 className="text-4xl uppercase leading-[0.95] sm:text-5xl">My Training</h1>
          </div>
        </div>
      </Section>
      <Section tone="mist" className="!pt-6">
        <div className="mx-auto max-w-3xl">{body}</div>
      </Section>
    </>
  );
}
