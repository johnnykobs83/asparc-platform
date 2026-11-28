/**
 * What the Members area holds. Plain data (no fs), so the dashboard and the
 * site can both import it. The files themselves live in /members-content,
 * outside /public, and are only served after a sign-in check.
 */
export type AccessKey = 'access_hub' | 'access_warmup' | 'access_downloads';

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
  kind: 'poster' | 'social' | 'pack';
  label: string;
  topic: number | null;
  type: 'application/pdf' | 'image/png';
}

const pad = (n: number) => String(n).padStart(2, '0');

export const PACK_FILE = 'ASPARC-Training-Health-Poster-Pack-A3.pdf';

export const DOWNLOADS: DownloadFile[] = [
  { file: PACK_FILE, kind: 'pack', label: 'All 14 posters (A3 PDF)', topic: null, type: 'application/pdf' },
  ...TOPICS.flatMap((t): DownloadFile[] => [
    { file: `ASPARC-${pad(t.n)}-${t.slug}-A3.pdf`, kind: 'poster', label: `${t.title} poster (A3 PDF)`, topic: t.n, type: 'application/pdf' },
    { file: `ASPARC-${pad(t.n)}-${t.slug}-social.png`, kind: 'social', label: `${t.title} social image (1080 × 1350)`, topic: t.n, type: 'image/png' },
  ]),
];

/** Only names on this list can ever be served. */
export const findDownload = (name: string): DownloadFile | null => DOWNLOADS.find((d) => d.file === name) ?? null;

export const downloadHref = (d: Pick<DownloadFile, 'file'>, inline = false) => `/members/download/${encodeURIComponent(d.file)}${inline ? '?view=1' : ''}`;
