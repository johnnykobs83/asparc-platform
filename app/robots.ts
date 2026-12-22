import type { MetadataRoute } from 'next';

export default function robots(): MetadataRoute.Robots {
  const base = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://www.asparc.com.au';
  return { rules: [{ userAgent: '*', allow: '/', disallow: ['/admin', '/api', '/pre-visit', '/schedule', '/members', '/report', '/join', '/pay'] }], sitemap: `${base}/sitemap.xml` };
}
