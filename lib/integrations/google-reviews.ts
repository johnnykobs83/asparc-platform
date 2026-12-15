import { fetchWithTimeout } from './log';

/**
 * Real Google reviews for the website, from the Places API (New), once ASPARC has them.
 * Needs GOOGLE_PLACES_API_KEY and GOOGLE_PLACE_ID in Vercel. Shown exactly as Google returns them
 * (no picking only the good ones) with Google's attribution, and only from 3 reviews up.
 * Cached for 12 hours by the caller – each lookup is a paid Places request.
 */
export interface GoogleReviews {
  rating: number;
  count: number;
  url: string | null;
  reviews: { author: string; rating: number; text: string; when: string; authorUrl: string | null }[];
}

export async function fetchGoogleReviews(): Promise<GoogleReviews | null> {
  const key = (process.env.GOOGLE_PLACES_API_KEY ?? '').trim();
  const place = (process.env.GOOGLE_PLACE_ID ?? '').trim();
  if (!key || !/^[A-Za-z0-9_-]{10,300}$/.test(place)) return null;
  try {
    const res = await fetchWithTimeout(`https://places.googleapis.com/v1/places/${place}?languageCode=en`, {
      headers: { 'X-Goog-Api-Key': key, 'X-Goog-FieldMask': 'rating,userRatingCount,googleMapsUri,reviews' },
      timeoutMs: 8_000,
    });
    if (!res.ok) return null;
    const j = (await res.json()) as {
      rating?: number;
      userRatingCount?: number;
      googleMapsUri?: string;
      reviews?: { rating?: number; text?: { text?: string }; relativePublishTimeDescription?: string; authorAttribution?: { displayName?: string; uri?: string } }[];
    };
    if (!j.rating || !j.userRatingCount || j.userRatingCount < 3) return null;
    return {
      rating: Math.round(j.rating * 10) / 10,
      count: j.userRatingCount,
      url: j.googleMapsUri ?? null,
      reviews: (j.reviews ?? [])
        .filter((r) => r.text?.text && r.authorAttribution?.displayName)
        .slice(0, 3)
        .map((r) => ({ author: r.authorAttribution!.displayName!, rating: r.rating ?? 0, text: r.text!.text!.slice(0, 500), when: r.relativePublishTimeDescription ?? '', authorUrl: r.authorAttribution?.uri ?? null })),
    };
  } catch {
    return null;
  }
}
