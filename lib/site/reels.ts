/**
 * ASPARC's own reels, shown on the website. To add one: put `<id>.mp4` (720×1280, H.264,
 * faststart) and `<id>.jpg` (a still) in /public/reels, plus
 * `<id>-share.jpg` (1200×630, the preview when the link is shared), then add it here. `pages` decides where
 * it shows besides /videos.
 */
export type ReelPage = 'home' | 'club' | 'speed';

export interface Reel {
  id: string;
  title: string;
  tag: string;
  /** Says what the video shows, for people who can't watch it. */
  text: string;
  seconds: number;
  /** Date it went on the site (YYYY-MM-DD). */
  added: string;
  pages: ReelPage[];
  cta: { href: string; label: string };
}

const EMAIL = 'performance@asparc.com.au';

export const REELS: Reel[] = [
  {
    id: 'squad-testing',
    title: 'We come to you: squad testing',
    tag: 'For clubs',
    text: 'We test your athletes at your club: aerobic fitness, speed, power and change of direction. You get a report with training recommendations.',
    seconds: 43,
    added: '2026-12-29',
    pages: ['home', 'club'],
    cta: { href: '/club-performance-services#enquire', label: 'Ask about your squad' },
  },
  {
    id: 'speed-coaching',
    title: 'Meet your ASPARC speed coach',
    tag: 'Speed development',
    text: 'Training hard but not getting faster? See how a coach helps: test your sprint, fix your technique, then build your plan and retest.',
    seconds: 43,
    added: '2026-12-29',
    pages: ['home', 'speed'],
    cta: { href: `mailto:${EMAIL}?subject=Speed%20coaching`, label: 'Email us to book' },
  },
  {
    id: 'wall-drive-drill',
    title: 'Wall-drive switch drill',
    tag: 'Try it',
    text: 'Two coaching points for sprint mechanics: keep a strong body line from head to heel, and drive the knee forward, then switch quickly and smoothly.',
    seconds: 29,
    added: '2026-12-29',
    pages: ['home', 'speed'],
    cta: { href: '/book?service=speed-development', label: 'Practise it with a coach' },
  },
];

export const reelsFor = (page: ReelPage) => REELS.filter((r) => r.pages.includes(page));
export const reelById = (id: string) => REELS.find((r) => r.id === id);
export const reelShare = (r: Pick<Reel, 'id'>) => `/reels/${r.id}-share.jpg`;
export const reelVideo = (r: Pick<Reel, 'id'>) => `/reels/${r.id}.mp4`;
export const reelPoster = (r: Pick<Reel, 'id'>) => `/reels/${r.id}.jpg`;
