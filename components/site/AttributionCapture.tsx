'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { attributionCookie, fromLandingUrl } from '@/lib/marketing/attribution';

/**
 * Remembers where a visitor came from (UTM tags or an ad click) for 30 days, so an enquiry or
 * booking made later is counted under the right channel. Only campaign tags are stored – no
 * personal information and no third-party tracking.
 */
export function AttributionCapture() {
  const pathname = usePathname();
  useEffect(() => {
    try {
      const a = fromLandingUrl(new URL(window.location.href));
      if (a) document.cookie = attributionCookie(a, window.location.protocol === 'https:');
    } catch {
      /* never break the page over tracking */
    }
  }, [pathname]);
  return null;
}
