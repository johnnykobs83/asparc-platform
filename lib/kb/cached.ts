import { revalidateTag, unstable_cache } from 'next/cache';
import { onlineBookingEnabled } from '../bookings/service';
import { fetchGoogleReviews } from '../integrations/google-reviews';
import { offerSpots, siteOffer } from '../site/live';
import { getPublicSiteData } from './service';

const SITE_DATA_TAG = 'site-data';

/**
 * Public site data for the website pages, cached for 60 seconds.
 * The Supabase adapter fetches with `cache: 'no-store'`, which on its own makes
 * every page render on demand; caching here lets pages be served from cache
 * (ISR) instead of querying the database on every visit.
 */
export const getCachedPublicSiteData = unstable_cache(
  async () => {
    const [site, onlineBooking] = await Promise.all([getPublicSiteData(), onlineBookingEnabled().catch(() => false)]);
    // Live numbers for the page: real spots left on "first N" offers and the website offer code.
    const [spots, offer, reviews] = await Promise.all([
      offerSpots(site.services).catch(() => ({})),
      siteOffer(site.services).catch(() => null),
      getCachedGoogleReviews().catch(() => null),
    ]);
    return { ...site, onlineBooking, spots, offer, reviews };
  },
  ['public-site-data'],
  {
    revalidate: 60,
    tags: [SITE_DATA_TAG],
  },
);

/** Google reviews change slowly and each lookup is a paid API call: refreshed twice a day. */
const getCachedGoogleReviews = unstable_cache(fetchGoogleReviews, ['google-reviews'], { revalidate: 12 * 3600 });

/** Call after an admin changes services or the knowledge base so the site updates immediately. */
export function refreshPublicSiteData(): void {
  try {
    revalidateTag(SITE_DATA_TAG);
  } catch {
    // Outside a Next.js request (tests, scripts) there is no cache to refresh.
  }
}
