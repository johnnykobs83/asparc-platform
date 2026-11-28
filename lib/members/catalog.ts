/**
 * What the Members area holds. Plain data (no fs), so the dashboard and the
 * site can both import it. The files themselves live in /members-content,
 * outside /public, and are only served after a sign-in check.
 */
export type AccessKey = 'access_hub' | 'access_warmup' | 'access_biomech' | 'access_downloads';

export const MEMBER_PAGES = [
  {
    slug: 'training-health',
    title: 'Training & Health Hub',
    file: 'training-health.html',
    access: 'access_hub' as AccessKey,
    blurb: '14 evidence-based topics: pre-activation, warm-up, 6-week periodisation, strength and LTAD, recovery and nutrition, with quizzes, badges and calculators.',
  },
  {
    slug: 'warm-up',
    title: 'The ASPARC Warm-Up',
    file: 'warm-up.html',
    access: 'access_warmup' as AccessKey,
    blurb: 'The Perform+ based warm-up: a phase planner by session and age group, and an on-pitch run-through.',
  },
  {
    slug: 'biomechanics',
    title: 'Biomechanics Lab',
    file: 'biomechanics.html',
    access: 'access_biomech' as AccessKey,
    blurb: 'Animated, slow-motion models of sprinting, cutting and landing, the squat and hinge, and kicking and jumping: good vs faulty technique, the research, cues and quizzes.',
  },
] as const;

export type MemberPageSlug = (typeof MEMBER_PAGES)[number]['slug'];

export const TOPICS = [
  { n: 1, slug: 'pre-activation', title: 'Pre-Activation', group: 'Train Smart' },
  { n: 2, slug: 'warm-up', title: 'The Warm-Up', group: 'Train Smart' },
  { n: 3, slug: 'periodisation', title: 'Periodisation', group: 'Train Smart' },
  { n: 4, slug: 'strength', title: 'Strength & LTAD', group: 'Train Smart' },
  { n: 5, slug: 'recovery', title: 'Recovery', group: 'Train Smart' },
  { n: 6, slug: 'environments', title: 'Heat & Cold', group: 'Train Smart' },
  { n: 7, slug: 'testing', title: 'Testing & Growth', group: 'Train Smart' },
  { n: 8, slug: 'nutrition', title: 'Nutrition Foundations', group: 'Fuel & Health' },
  { n: 9, slug: 'fuelling', title: 'Fuelling Enough', group: 'Fuel & Health' },
  { n: 10, slug: 'match-day', title: 'Match-Day Fuel', group: 'Fuel & Health' },
  { n: 11, slug: 'protein', title: 'Protein', group: 'Fuel & Health' },
  { n: 12, slug: 'recovery-nutrition', title: 'Recovery Nutrition', group: 'Fuel & Health' },
  { n: 13, slug: 'hydration', title: 'Hydration', group: 'Fuel & Health' },
  { n: 14, slug: 'recipes', title: 'Recipes', group: 'Fuel & Health' },
] as const;

export interface DownloadFile {
  file: string;
  kind: 'poster' | 'social' | 'pack' | 'video' | 'captions';
  label: string;
  topic: number | null;
  type: 'application/pdf' | 'image/png' | 'video/mp4' | 'text/plain; charset=utf-8';
  /** Which access switch unlocks it (posters and socials: access_downloads). */
  access?: AccessKey;
}

const pad = (n: number) => String(n).padStart(2, '0');

export const PACK_FILE = 'ASPARC-Training-Health-Poster-Pack-A3.pdf';

/** Biomechanics Lab social media videos: 1080 × 1920 (9:16), about 25 s, silent. */
export const VIDEOS = [
  { n: 1, slug: 'sprinting', title: 'Sprinting', hook: 'Stop reaching. Start pushing.' },
  { n: 2, slug: 'cutting', title: 'Cutting (ACL)', hook: "Most ACL injuries aren't from tackles." },
  { n: 3, slug: 'landing', title: 'Landing', hook: 'Land like a cat, not a plank.' },
  { n: 4, slug: 'squat', title: 'The Squat', hook: '"Never let your knees pass your toes"? Myth.' },
  { n: 5, slug: 'kicking', title: 'Kicking', hook: 'Kick harder by swinging harder? Not quite.' },
] as const;

export const CAPTIONS_FILE = 'ASPARC-Biomech-captions.txt';

export const DOWNLOADS: DownloadFile[] = [
  { file: PACK_FILE, kind: 'pack', label: 'All 14 posters (A3 PDF)', topic: null, type: 'application/pdf' },
  ...TOPICS.flatMap((t): DownloadFile[] => [
    { file: `ASPARC-${pad(t.n)}-${t.slug}-A3.pdf`, kind: 'poster', label: `${t.title} poster (A3 PDF)`, topic: t.n, type: 'application/pdf' },
    { file: `ASPARC-${pad(t.n)}-${t.slug}-social.png`, kind: 'social', label: `${t.title} social image (1080 × 1350)`, topic: t.n, type: 'image/png' },
  ]),
  ...VIDEOS.map((v): DownloadFile => ({ file: `ASPARC-Biomech-${pad(v.n)}-${v.slug}.mp4`, kind: 'video', label: `${v.title} video (9:16 MP4)`, topic: v.n, type: 'video/mp4', access: 'access_biomech' })),
  { file: CAPTIONS_FILE, kind: 'captions', label: 'Post captions, sources and hashtags (text)', topic: null, type: 'text/plain; charset=utf-8', access: 'access_biomech' },
];

/** Only names on this list can ever be served. */
export const findDownload = (name: string): DownloadFile | null => DOWNLOADS.find((d) => d.file === name) ?? null;

export const downloadHref = (d: Pick<DownloadFile, 'file'>, inline = false) => `/members/download/${encodeURIComponent(d.file)}${inline ? '?view=1' : ''}`;
