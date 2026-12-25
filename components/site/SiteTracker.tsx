'use client';

import { usePathname } from 'next/navigation';
import { useEffect, useRef } from 'react';

/**
 * Anonymous website counter for the daily summary: one ping per page view, plus Book online,
 * call and email clicks. Sends no identifiers – only the page, where the visit came from
 * (utm_source or the referring site's name), the device type and whether this is the
 * device's first page today (a date kept in this browser, never sent). Honours Do Not Track.
 */
const DAY_KEY = 'asparc_seen_day';

function send(body: Record<string, unknown>) {
  try {
    const json = JSON.stringify(body);
    if (navigator.sendBeacon) navigator.sendBeacon('/api/t', json);
    else void fetch('/api/t', { method: 'POST', body: json, keepalive: true });
  } catch {
    /* never break the page */
  }
}

const device = () => {
  const w = window.innerWidth;
  return w < 768 ? 'mobile' : w < 1100 && navigator.maxTouchPoints > 0 ? 'tablet' : 'desktop';
};

function optedOut() {
  const n = navigator as Navigator & { globalPrivacyControl?: boolean };
  return n.doNotTrack === '1' || n.globalPrivacyControl === true;
}

export function SiteTracker() {
  const pathname = usePathname();
  const landing = useRef<{ r: string; u: string } | null>(null);

  // Where this visit came from: worked out once, on the first page of the visit.
  if (landing.current === null && typeof window !== 'undefined') {
    let r = '';
    try {
      const ref = document.referrer ? new URL(document.referrer) : null;
      if (ref && ref.host !== window.location.host) r = ref.host;
    } catch { /* ignore */ }
    const u = new URLSearchParams(window.location.search).get('utm_source') ?? '';
    landing.current = { r, u };
  }

  useEffect(() => {
    if (optedOut() || !pathname) return;
    const today = new Date().toLocaleDateString('en-CA');
    let first = false;
    try {
      first = localStorage.getItem(DAY_KEY) !== today;
      if (first) localStorage.setItem(DAY_KEY, today);
    } catch {
      first = false;
    }
    const l = landing.current ?? { r: '', u: '' };
    send({ k: 'view', p: pathname, r: l.r, u: l.u, d: device(), v: first });
  }, [pathname]);

  useEffect(() => {
    if (optedOut()) return;
    const onClick = (e: MouseEvent) => {
      const a = (e.target as Element | null)?.closest?.('a');
      const href = a?.getAttribute('href');
      if (!href) return;
      let k: string | null = null;
      if (href.startsWith('tel:')) k = 'call_click';
      else if (href.startsWith('mailto:')) k = 'email_click';
      else {
        try {
          const url = new URL(href, window.location.href);
          if (url.host === window.location.host && (url.pathname === '/book' || url.pathname.startsWith('/book/'))) k = 'book_click';
        } catch { /* ignore */ }
      }
      if (k) {
        const l = landing.current ?? { r: '', u: '' };
        send({ k, p: window.location.pathname, r: l.r, u: l.u, d: device() });
      }
    };
    document.addEventListener('click', onClick, { capture: true });
    return () => document.removeEventListener('click', onClick, { capture: true });
  }, []);

  return null;
}
