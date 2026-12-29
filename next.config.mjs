/** @type {import('next').NextConfig} */
const securityHeaders = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains; preload' },
];

const nextConfig = {
  poweredByHeader: false,
  // The Members-area files live outside /public and are read from disk by these routes.
  outputFileTracingIncludes: {
    '/members/training-health': ['./members-content/*.html'],
    '/members/warm-up': ['./members-content/*.html'],
    '/members/biomechanics': ['./members-content/*.html'],
    '/members/download/**': ['./members-content/downloads/*'],
    '/admin/tools/movement': ['./staff-content/*.html'],
  },
  reactStrictMode: true,
  async headers() {
    return [
      { source: '/:path*', headers: securityHeaders },
      // Reels: videos and stills – kept by the browser for a week, so replays don't download again.
      { source: '/reels/:path*', headers: [{ key: 'Cache-Control', value: 'public, max-age=604800' }] },
      // Movement Analysis takes posture photos with the phone camera inside the page.
      // Listed after the site-wide headers so this Permissions-Policy wins for this page only.
      {
        source: '/admin/tools/movement',
        headers: [{ key: 'Permissions-Policy', value: 'camera=(self), microphone=(), geolocation=()' }],
      },
      // Members area: private to signed-in members – never indexed or shared-cached.
      {
        source: '/report/:path*',
        headers: [
          { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
          { key: 'Cache-Control', value: 'private, no-store' },
        ],
      },
      {
        source: '/members/:path*',
        headers: [
          { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
          { key: 'Cache-Control', value: 'private, no-store' },
        ],
      },
      // The admin area must never be indexed or cached by shared caches.
      {
        source: '/admin/:path*',
        headers: [
          { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
          { key: 'Cache-Control', value: 'no-store' },
        ],
      },
    ];
  },
};

export default nextConfig;
