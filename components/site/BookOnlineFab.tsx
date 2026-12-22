import { bookHref } from '@/lib/site/book-cta';

/** Floating BOOK ONLINE button for the Members area and Training IQ (the site-wide book bar is hidden there). */
export function BookOnlineFab({ source = 'members' }: { source?: 'members' | 'training' | 'app' }) {
  return (
    <a
      href={bookHref(source)}
      className="fixed bottom-[max(1rem,env(safe-area-inset-bottom))] right-[max(1rem,env(safe-area-inset-right))] z-40 inline-flex items-center gap-2 rounded-full bg-royal px-5 py-3.5 font-display text-[15px] font-bold uppercase tracking-wider text-white shadow-[0_10px_28px_-8px_rgba(20,81,156,0.65)] hover:bg-royal-600 print:hidden"
      aria-label="Book online with ASPARC"
    >
      <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect x="3" y="5" width="18" height="16" rx="2" />
        <path d="M8 3v4M16 3v4M3 10h18" />
      </svg>
      Book online
    </a>
  );
}
