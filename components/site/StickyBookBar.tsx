'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import type { SiteOffer } from '@/lib/site/live';

const HIDE_ON = ['/book', '/members', '/unsubscribe', '/pre-visit', '/report'];

/**
 * Phones: a booking bar fixed to the foot of the screen once the visitor scrolls,
 * carrying the live website offer code when there is one. Hidden on the booking page itself.
 */
export function StickyBookBar({ onlineBooking, offer }: { onlineBooking: boolean; offer: SiteOffer | null }) {
  const pathname = usePathname() ?? '/';
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const on = () => setShown(window.scrollY > 320);
    on();
    window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, []);
  if (HIDE_ON.some((p) => pathname.startsWith(p))) return null;
  const href = onlineBooking ? `/book${offer ? `?code=${encodeURIComponent(offer.code)}` : ''}` : '/contact?form=booking';
  return (
    <div
      className={`fixed inset-x-0 bottom-0 z-40 border-t border-white/10 bg-charcoal/95 text-white shadow-[0_-12px_30px_-12px_rgba(16,24,32,0.6)] backdrop-blur transition-transform duration-300 md:hidden ${shown ? 'translate-y-0' : 'translate-y-full'}`}
      aria-hidden={!shown}
    >
      <div className="flex items-center gap-3 px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <div className="min-w-0 flex-1 text-xs leading-tight">
          {offer ? (
            <>
              <span className="block font-display text-sm font-bold uppercase tracking-wider text-sky">{offer.text} with {offer.code}</span>
              <span className="block truncate text-white/70">{offer.description}{offer.ends_on ? ` · ends ${new Date(`${offer.ends_on}T00:00:00`).toLocaleDateString('en-AU', { day: 'numeric', month: 'short' })}` : ''}</span>
            </>
          ) : (
            <>
              <span className="block font-display text-sm font-bold uppercase tracking-wider">Ready to start?</span>
              <span className="block text-white/70">{onlineBooking ? 'Pick a time – confirmed straight away' : 'Request a time – we’ll confirm with you'}</span>
            </>
          )}
        </div>
        <Link href={href} tabIndex={shown ? 0 : -1} className="btn-primary pulse-ring shrink-0 !px-5 !py-3">
          Book now
        </Link>
      </div>
    </div>
  );
}
