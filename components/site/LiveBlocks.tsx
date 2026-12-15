import Link from 'next/link';
import type { GoogleReviews } from '@/lib/integrations/google-reviews';
import type { SiteOffer } from '@/lib/site/live';
import { CountUp } from './Motion';

/** True numbers only. */
const STATS: { to: number; suffix?: string; label: string }[] = [
  { to: 20, suffix: '+', label: 'Years in professional football high performance' },
  { to: 1, suffix: ':1', label: 'Individual coaching, built around you' },
  { to: 12, label: 'Athletes max per Academy group' },
  { to: 6, label: 'Days a week of Academy sessions' },
];

export function StatsBand() {
  return (
    <section className="relative overflow-hidden bg-royal text-white" aria-label="ASPARC in numbers">
      <div className="speed-lines absolute inset-0 opacity-60" aria-hidden="true" />
      <div className="container-x relative grid grid-cols-2 gap-8 py-14 lg:grid-cols-4" data-reveal>
        {STATS.map((s) => (
          <div key={s.label}>
            <p className="font-display text-6xl font-extrabold leading-none sm:text-7xl">
              <CountUp to={s.to} suffix={s.suffix} />
            </p>
            <p className="mt-3 max-w-[16rem] text-sm uppercase tracking-wider text-white/75">{s.label}</p>
          </div>
        ))}
      </div>
    </section>
  );
}

/** Book-now strip between sections, with the live website offer code when there is one. */
export function BookStrip({ onlineBooking, offer }: { onlineBooking: boolean; offer: SiteOffer | null }) {
  const href = onlineBooking ? `/book${offer ? `?code=${encodeURIComponent(offer.code)}` : ''}` : '/contact?form=booking';
  return (
    <section className="bg-charcoal text-white" aria-label="Book a session">
      <div className="container-x flex flex-col items-start justify-between gap-6 py-10 md:flex-row md:items-center" data-reveal>
        <div>
          {offer ? (
            <>
              <p className="eyebrow mb-2 text-sky">Launch offer · {offer.text}</p>
              <p className="font-display text-3xl font-bold uppercase leading-tight sm:text-4xl">
                Use code <span className="rounded bg-white/10 px-2 text-sky">{offer.code}</span> when you book
              </p>
              <p className="mt-2 text-sm text-white/70">
                {offer.description}
                {offer.services.length ? ` · ${offer.services.join(', ')}` : ''}
                {offer.first_visit_only ? ' · first visits only' : ''}
                {offer.ends_on ? ` · ends ${new Date(`${offer.ends_on}T00:00:00`).toLocaleDateString('en-AU', { day: 'numeric', month: 'long' })}` : ''}
              </p>
            </>
          ) : (
            <>
              <p className="eyebrow mb-2 text-sky">Bundoora · 104/12 Ormond Blvd</p>
              <p className="font-display text-3xl font-bold uppercase leading-tight sm:text-4xl">Your first session is one click away</p>
              <p className="mt-2 text-sm text-white/70">{onlineBooking ? 'Choose a time that suits you – it’s confirmed straight away.' : 'Tell us when suits you and we’ll confirm it.'}</p>
            </>
          )}
        </div>
        <Link href={href} className="btn-primary pulse-ring shrink-0">Book now</Link>
      </div>
    </section>
  );
}

/** Real Google reviews, shown only once ASPARC has some (and Google Places is connected). */
export function ReviewsBlock({ reviews }: { reviews: GoogleReviews }) {
  return (
    <section className="bg-white" aria-label="Google reviews">
      <div className="container-x py-20" data-reveal>
        <div className="flex flex-wrap items-end justify-between gap-6">
          <div>
            <p className="eyebrow mb-3 text-royal">What clients say</p>
            <h2 className="text-4xl uppercase leading-[0.95] sm:text-5xl">
              {reviews.rating.toFixed(1)} <span className="text-royal">★</span> on Google
            </h2>
            <p className="mt-2 text-muted">From {reviews.count} reviews</p>
          </div>
          {reviews.url && (
            <a href={reviews.url} target="_blank" rel="noopener noreferrer" className="btn-outline-dark">Read all reviews on Google</a>
          )}
        </div>
        <ul className="mt-10 grid gap-5 md:grid-cols-3">
          {reviews.reviews.map((r, i) => (
            <li key={i} className="card flex flex-col p-6">
              <p className="text-royal" aria-label={`${r.rating} out of 5 stars`}>{'★'.repeat(Math.round(r.rating))}<span className="text-line">{'★'.repeat(5 - Math.round(r.rating))}</span></p>
              <p className="mt-3 flex-1 text-[15px] leading-relaxed">“{r.text}”</p>
              <p className="mt-4 text-sm font-semibold">
                {r.authorUrl ? <a href={r.authorUrl} target="_blank" rel="noopener noreferrer" className="hover:underline">{r.author}</a> : r.author}
                <span className="font-normal text-muted"> · {r.when}</span>
              </p>
            </li>
          ))}
        </ul>
        <p className="mt-6 text-xs text-muted">Reviews from Google</p>
      </div>
    </section>
  );
}
