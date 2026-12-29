import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ReelFeature, ReelStrip } from '@/components/site/Reels';
import { BRAND } from '@/lib/brand';
import { REELS, reelById, reelPoster, reelShare, reelVideo } from '@/lib/site/reels';

/** One page per reel, so a post can link straight to it and shows a proper preview when shared. */
type Props = { params: Promise<{ id: string }> };
export const dynamicParams = false;
export const generateStaticParams = () => REELS.map((r) => ({ id: r.id }));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const reel = reelById((await params).id);
  if (!reel) return {};
  return {
    title: reel.title,
    description: reel.text,
    alternates: { canonical: `/videos/${reel.id}` },
    openGraph: { type: 'website', siteName: BRAND.name, locale: 'en_AU', title: reel.title, description: reel.text, url: `/videos/${reel.id}`, images: [{ url: reelShare(reel), width: 1200, height: 630, alt: reel.title }] },
    twitter: { card: 'summary_large_image', title: reel.title, description: reel.text, images: [reelShare(reel)] },
  };
}

export default async function Page({ params }: Props) {
  const reel = reelById((await params).id);
  if (!reel) notFound();
  const base = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://www.asparc.com.au';
  // Tells Google this page is a video, so it can appear in video results.
  const ld = { '@context': 'https://schema.org', '@type': 'VideoObject', name: reel.title, description: reel.text, thumbnailUrl: [`${base}${reelPoster(reel)}`], contentUrl: `${base}${reelVideo(reel)}`, uploadDate: `${reel.added}T09:00:00+11:00`, duration: `PT${reel.seconds}S`, publisher: { '@type': 'Organization', name: BRAND.fullName, url: base } };
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ld).replace(/</g, '\\u003c') }} />
      <ReelFeature reel={reel} eyebrow={reel.tag} title={reel.title} headingLevel="h1">
        <Link href="/book" className="btn-outline">Book online</Link>
      </ReelFeature>
      <ReelStrip reels={REELS.filter((r) => r.id !== reel.id)} eyebrow="Watch next" title="More from ASPARC" columns={2} />
    </>
  );
}
