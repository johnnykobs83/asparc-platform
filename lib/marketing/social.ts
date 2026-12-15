import { z } from 'zod';
import { SOCIAL_CHANNELS, SOCIAL_FORMATS, SOCIAL_STATUSES } from '../db/types';
import { addDays } from '../time/melbourne';

export const PostInput = z.object({
  post_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Choose a date'),
  channel: z.enum(SOCIAL_CHANNELS),
  format: z.enum(SOCIAL_FORMATS),
  title: z.string().trim().min(2, 'Give the post a working title').max(120),
  caption: z.string().max(2200).default(''),
  hashtags: z.string().trim().max(600).default(''),
  status: z.enum(SOCIAL_STATUSES).default('idea'),
  media_url: z.string().trim().max(500).refine((v) => !v || /^https:\/\/\S+$/.test(v), 'Use an https:// link').nullable().optional().transform((v) => v || null),
  link_id: z.string().uuid().nullable().optional(),
  posted_url: z.string().trim().max(500).refine((v) => !v || /^https:\/\/\S+$/.test(v), 'Use an https:// link').nullable().optional().transform((v) => v || null),
  notes: z.string().trim().max(2000).nullable().optional().transform((v) => v || null),
  /** Set after an upload through /api/admin/marketing/posts/[id]/media. */
  media_path: z.string().regex(/^marketing\/posts\/[0-9a-f-]{36}\/[a-z0-9._-]{1,80}$/).nullable().optional(),
});

/** Photo/video for auto-posting: what Instagram accepts. */
export const MEDIA_TYPES: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'video/mp4': 'mp4', 'video/quicktime': 'mov' };

/**
 * Starter ideas for the six-week Bundoora launch: two or three posts a week, as ideas for
 * Johnny to film and write. Only true, already-published facts (services, prices from the
 * Pricing page, location) – no results, testimonials or claims are invented.
 */
const IDEAS: { week: number; day: number; channel: 'instagram' | 'facebook' | 'google'; format: 'reel' | 'carousel' | 'image' | 'story' | 'post'; title: string; notes: string; link: string | null }[] = [
  { week: 0, day: 0, channel: 'instagram', format: 'reel', title: 'We’re open in Bundoora – clinic walk-through', notes: 'Film a 20–30 s walk-through of the clinic at 104/12 Ormond Blvd. Show the training floor and treatment room. End on “Book online – link in bio”.', link: 'ig' },
  { week: 0, day: 2, channel: 'google', format: 'post', title: 'Google profile post: now open + book online', notes: 'Short “What’s new” post on the Google Business Profile with a clinic photo and the Book button.', link: 'gbp-book' },
  { week: 0, day: 4, channel: 'instagram', format: 'carousel', title: 'Meet John – who we are', notes: 'Slides: photo, John’s background in professional football high performance, what ASPARC does, how to book. Use only facts from the About page.', link: 'ig' },
  { week: 1, day: 0, channel: 'instagram', format: 'reel', title: 'Individual 6-Week High-Performance Program', notes: 'Explain what the 6 weeks include and the introductory price for the first 10 athletes (check the Pricing page before posting).', link: 'ig-6week' },
  { week: 1, day: 3, channel: 'facebook', format: 'image', title: 'Local clubs: pre-season testing and S&C', notes: 'Post for local football/AFL/netball clubs about Athletic Profiling and club services. Tag clubs only with their permission.', link: 'fb' },
  { week: 2, day: 0, channel: 'instagram', format: 'reel', title: 'Speed development – one drill, coached', notes: 'Show one sprint drill with two coaching points. Education only – no promises of results.', link: 'ig' },
  { week: 2, day: 2, channel: 'instagram', format: 'story', title: 'This week’s open times', notes: 'Story with this week’s available booking times and the booking link sticker.', link: 'ig' },
  { week: 2, day: 4, channel: 'google', format: 'post', title: 'Google profile post: Remedial massage 30/45/60 min', notes: 'Service post with the three lengths and prices from the Pricing page.', link: 'gbp-book' },
  { week: 3, day: 0, channel: 'instagram', format: 'carousel', title: 'What happens in Athletic Profiling', notes: 'Slides walking through the tests in an Athletic Profiling session and what the athlete gets afterwards.', link: 'ig' },
  { week: 3, day: 3, channel: 'instagram', format: 'reel', title: 'Express Personal Training – a 30-minute session', notes: 'Time-lapse or highlights of an Express PT session (with the client’s written OK to film).', link: 'ig' },
  { week: 4, day: 0, channel: 'facebook', format: 'post', title: 'Football Performance Academy – Term 1 enrolments', notes: 'Academy post for parents: age groups, session days, enrol link. Never show children without written guardian consent.', link: 'fb' },
  { week: 4, day: 2, channel: 'instagram', format: 'reel', title: 'Strength basics – hinge pattern', notes: 'Education reel on the hip hinge (can reuse an ASPARC reel). End with “Book a session – link in bio”.', link: 'ig' },
  { week: 5, day: 0, channel: 'instagram', format: 'carousel', title: 'Behind the scenes – a week at ASPARC Bundoora', notes: 'Photos from the week (with permission from anyone shown).', link: 'ig' },
  { week: 5, day: 3, channel: 'google', format: 'post', title: 'Google profile post: book your first session', notes: 'Simple post with the Book button and a clinic photo.', link: 'gbp-book' },
];

export function starterPosts(startYmd: string, linkIds: Record<string, string>) {
  return IDEAS.map((i) => ({
    post_date: addDays(startYmd, i.week * 7 + i.day),
    channel: i.channel,
    format: i.format,
    title: i.title,
    caption: '',
    hashtags: i.channel === 'instagram' ? '#Bundoora #MelbourneNorth #StrengthAndConditioning #SportsPerformance #ASPARC' : '',
    status: 'idea' as const,
    notes: i.notes,
    link_id: (i.link && linkIds[i.link]) || null,
  }));
}
