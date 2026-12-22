import type { MetadataRoute } from 'next';

/** Lets clients add ASPARC to their phone's home screen as an app: Training IQ, testing reports and booking in one place. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/members/training',
    name: 'ASPARC – Training, testing & booking',
    short_name: 'ASPARC',
    description: 'Your ASPARC training program, testing reports and online booking.',
    start_url: '/members/training?utm_source=asparc-app&utm_medium=app',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#FFFFFF',
    theme_color: '#14519C',
    categories: ['health', 'fitness', 'sports'],
    icons: [
      { src: '/brand/app-icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/brand/app-icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
    ],
    shortcuts: [
      { name: 'My Training', url: '/members/training', icons: [{ src: '/brand/app-icon-192.png', sizes: '192x192' }] },
      { name: 'Book online', url: '/book?utm_source=asparc-app&utm_medium=app', icons: [{ src: '/brand/app-icon-192.png', sizes: '192x192' }] },
      { name: 'Members', url: '/members', icons: [{ src: '/brand/app-icon-192.png', sizes: '192x192' }] },
    ],
  };
}
