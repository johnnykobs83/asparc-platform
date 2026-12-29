'use client';

import { useEffect, useRef, useState } from 'react';

/**
 * A vertical reel: shows only its still until someone presses play, so the video file is not
 * downloaded before then. Plays with sound and the browser's own controls; starting one pauses
 * any other reel on the page.
 */
export function ReelPlayer({ src, poster, title, seconds }: { src: string; poster: string; title: string; seconds: number }) {
  const [on, setOn] = useState(false);
  const video = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    if (!on) return;
    video.current?.focus();
    // If the browser refuses to start it, its own controls are there to press.
    video.current?.play().catch(() => undefined);
  }, [on]);

  function pauseOthers() {
    document.querySelectorAll<HTMLVideoElement>('video[data-reel]').forEach((v) => {
      if (v !== video.current) v.pause();
    });
  }

  return (
    <div className="relative aspect-[9/16] overflow-hidden rounded-2xl bg-charcoal shadow-[0_24px_50px_-24px_rgba(16,24,32,0.6)]">
      {on ? (
        <video ref={video} data-reel controls playsInline preload="auto" poster={poster} src={src} onPlay={pauseOthers} aria-label={title} className="h-full w-full object-cover" />
      ) : (
        <button type="button" onClick={() => setOn(true)} aria-label={`Play video: ${title} (${seconds} seconds, with music)`} className="group absolute inset-0 h-full w-full cursor-pointer">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={poster} alt="" width={720} height={1280} loading="lazy" decoding="async" className="h-full w-full object-cover transition duration-500 motion-safe:group-hover:scale-[1.03]" />
          <span className="absolute inset-0 bg-gradient-to-t from-charcoal/60 via-transparent to-transparent" aria-hidden="true" />
          <span className="absolute left-1/2 top-[66%] flex h-20 w-20 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-white text-royal shadow-2xl transition duration-300 motion-safe:group-hover:scale-110" aria-hidden="true">
            <svg viewBox="0 0 24 24" className="ml-1 h-9 w-9" fill="currentColor"><path d="M7 4.5v15a1 1 0 0 0 1.5.86l12.5-7.5a1 1 0 0 0 0-1.72L8.5 3.64A1 1 0 0 0 7 4.5z" /></svg>
          </span>
          <span className="absolute bottom-4 right-4 rounded-full bg-charcoal/80 px-3 py-1 text-xs font-semibold text-white" aria-hidden="true">0:{String(seconds).padStart(2, '0')}</span>
        </button>
      )}
    </div>
  );
}
