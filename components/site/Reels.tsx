import Link from 'next/link';
import type { ReactNode } from 'react';
import { reelPoster, reelVideo, type Reel } from '@/lib/site/reels';
import { ReelPlayer } from './ReelPlayer';
import { Section, SectionHeading, cx } from './ui';

function ReelCta({ reel, className }: { reel: Reel; className: string }) {
  return reel.cta.href.startsWith('mailto:') ? (
    <a href={reel.cta.href} className={className}>{reel.cta.label}</a>
  ) : (
    <Link href={reel.cta.href} className={className}>{reel.cta.label}</Link>
  );
}

const Player = ({ reel }: { reel: Reel }) => <ReelPlayer src={reelVideo(reel)} poster={reelPoster(reel)} title={reel.title} seconds={reel.seconds} />;

/** Reels side by side; on a phone they swipe sideways so the page stays short. */
export function ReelGrid({ reels, stack = false, columns = 3 }: { reels: Reel[]; stack?: boolean; columns?: 2 | 3 }) {
  return (
    <ul className={cx('grid gap-6', stack ? 'sm:grid-cols-2 lg:grid-cols-3' : '-mx-5 snap-x snap-mandatory scroll-px-5 auto-cols-[76%] grid-flow-col overflow-x-auto px-5 pb-4 sm:mx-0 sm:auto-cols-auto sm:grid-flow-row sm:overflow-visible sm:px-0', !stack && (columns === 2 ? 'sm:max-w-2xl sm:grid-cols-2' : 'sm:grid-cols-3'))}>
      {reels.map((r) => (
        <li key={r.id} className="flex snap-start flex-col">
          <Player reel={r} />
          <p className="eyebrow mt-5 text-royal">{r.tag}</p>
          <h3 className="mt-1.5 text-2xl uppercase leading-tight"><Link href={`/videos/${r.id}`} className="hover:text-royal">{r.title}</Link></h3>
          <p className="mt-2 flex-1 text-[15px] leading-relaxed text-muted">{r.text}</p>
          <ReelCta reel={r} className="mt-4 self-start font-display text-sm font-semibold uppercase tracking-wider text-royal underline underline-offset-4 hover:text-charcoal" />
        </li>
      ))}
    </ul>
  );
}

export function ReelStrip({ reels, eyebrow, title, intro, tone = 'white', more = true, columns }: { columns?: 2 | 3; reels: Reel[]; eyebrow: string; title: ReactNode; intro?: string; tone?: 'white' | 'mist'; more?: boolean }) {
  if (reels.length === 0) return null;
  return (
    <Section tone={tone} id="videos" className="scroll-mt-20">
      <SectionHeading eyebrow={eyebrow} title={title} intro={intro} />
      <ReelGrid reels={reels} columns={columns} />
      {more && <Link href="/videos" className="btn-outline-dark mt-8">All videos</Link>}
    </Section>
  );
}

/** One reel next to its message – used where a page is about one thing. */
export function ReelFeature({ reel, eyebrow, title, headingLevel: H = 'h2', children }: { reel: Reel; eyebrow: string; title: ReactNode; headingLevel?: 'h1' | 'h2'; children?: ReactNode }) {
  return (
    <section className="relative overflow-hidden bg-charcoal text-white" aria-label={reel.title}>
      <div className="speed-lines absolute inset-0" aria-hidden="true" />
      <div className="container-x relative grid gap-10 py-16 sm:py-20 md:grid-cols-12 md:items-center">
        <div className="mx-auto w-full max-w-[320px] md:order-2 md:col-span-5">
          <Player reel={reel} />
        </div>
        <div className="md:col-span-7">
          <p className="eyebrow mb-3">{eyebrow}</p>
          <H className="text-balance text-5xl uppercase leading-[0.92] sm:text-6xl">{title}</H>
          <p className="mt-6 max-w-xl text-lg leading-relaxed text-white/75">{reel.text}</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <ReelCta reel={reel} className="btn-primary" />
            {children}
          </div>
        </div>
      </div>
    </section>
  );
}
