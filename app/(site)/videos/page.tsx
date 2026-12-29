import type { Metadata } from 'next';
import { ReelGrid } from '@/components/site/Reels';
import { CtaBand, PageHero, Section } from '@/components/site/ui';
import { IMAGES } from '@/lib/brand';
import { REELS } from '@/lib/site/reels';

export const metadata: Metadata = { title: 'Videos', description: 'Short ASPARC videos: squad testing at your club, speed coaching and sprint drills to try.' };

export default function Page() {
  return (
    <>
      <PageHero eyebrow="Videos" title={<>Watch. Learn. <span className="text-sky">Move.</span></>} intro="Short videos on how ASPARC tests and coaches, plus drills to try. Turn your sound on." image={IMAGES.performance} />
      <Section>
        <ReelGrid reels={REELS} stack />
      </Section>
      <CtaBand title="Ready to start?" text="Book a session online, or tell us about your goals or your club." primary={{ href: '/book', label: 'Book online' }} secondary={{ href: '/contact', label: 'Send an enquiry' }} />
    </>
  );
}
