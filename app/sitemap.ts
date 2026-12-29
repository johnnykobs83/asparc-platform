import type { MetadataRoute } from 'next';
import { REELS } from '@/lib/site/reels';

const PATHS = ['', '/club-performance-services', '/clinic', '/consulting', '/sports-performance', '/performance-academy', '/rehabilitation', '/recovery-remedial-massage', '/performance-testing', '/videos', ...REELS.map((r) => `/videos/${r.id}`), '/about', '/contact', '/book', '/privacy-policy', '/terms-and-conditions'];

export default function sitemap(): MetadataRoute.Sitemap {
  const base = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://www.asparc.com.au';
  return PATHS.map((p) => ({ url: `${base}${p}`, changeFrequency: 'monthly', priority: p === '' ? 1 : 0.7 }));
}
