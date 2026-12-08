'use client';

/* eslint-disable @next/next/no-img-element -- same reason as ResponsiveImage: next/image resizing is a no-op in
   this vinext/Cloudflare deployment, so the static phone hero ships pre-generated WebP variants. */
import { useSyncExternalStore } from 'react';
import { DirectionHeroVideo } from '../DirectionHeroVideo';
import { useViewportVariant } from '../../hooks/useViewportVariant';

// HOME v2. Desktop and tablet keep the existing footage; ≤760 px gets one still instead of the 2.6 MB
// phone montage. Owner selected photo A, «Каркас і простір», on 03.11.
// Keep the SAME <picture>/<img> DOM node from SSR through hydration on a phone.
// Before this experiment the server rendered DirectionHeroVideo's responsive poster, then the client
// replaced it with a new img.hv2-hero-still. That remount could register a late image LCP
// candidate even when the responsive file was already fetched; verify LCP before/after in PSI.
// This is a generated illustration, not a completed RUBIKON project. HOME keeps «Ілюстрація».
const STATIC_QUERY = '(max-width: 760px)';
export const HERO_STATIC_SRC = '/media/home-v2/concepts/hero-frame-photo-v1-1024w.c735669a.webp';
const HERO_STATIC_SRCSET = '/media/home-v2/concepts/hero-frame-photo-v1-480w.56dee54d.webp 480w, /media/home-v2/concepts/hero-frame-photo-v1-768w.d8b7e3a1.webp 768w, /media/home-v2/concepts/hero-frame-photo-v1-1024w.c735669a.webp 1024w';

// The desktop clips carry the hero's 0.85 slow-down in the file: re-timed and motion-interpolated to an even 30 fps
// (scripts/retime-hero-clips.py), they play at 1.0 and every frame stays on screen for two 60 Hz refreshes. Slowed down
// in the browser instead, the 24–30 fps footage came out at 20–25 fps, each frame held for three refreshes, and the
// camera moved in steps (smoothness audit, 15.10, OD-S1 option B).
const desktopSources = [
  '/media/about/straight-line-14377591-v4.mp4',
  '/media/about/blueprint-v4.mp4',
  '/media/about/drilling-29913842-v4.mp4',
  '/media/about/welding-v4.mp4',
  '/media/about/structure-v4.mp4',
];

function subscribe(onChange: () => void) {
  const media = window.matchMedia(STATIC_QUERY);
  media.addEventListener('change', onChange);
  return () => media.removeEventListener('change', onChange);
}

export function HomeV2HeroMedia() {
  const { variant, hasResolvedViewport } = useViewportVariant();
  // The server does not know the viewport: SSR always produces the responsive poster <picture>.
  // Keep its node and the same srcset/preload across hydration on ≤760px. The videos are not
  // mounted there; tablet/desktop footage only appears after the viewport is known.
  const isStatic = useSyncExternalStore(subscribe, () => window.matchMedia(STATIC_QUERY).matches, () => false);
  const tablet = !isStatic && variant === 'tablet';
  return (
    <DirectionHeroVideo
      key={tablet && hasResolvedViewport ? 'home-tablet' : 'home-default'}
      sources={tablet ? ['/media/about/home-tablet-montage-v3.mp4'] : desktopSources}
      poster={tablet ? '/media/about/home-tablet-poster.webp' : '/media/about/straight-line-poster.webp'}
      posterClassName="hv2-hero-still"
      mobilePoster={HERO_STATIC_SRC}
      mobilePosterSrcSet={HERO_STATIC_SRCSET}
      mobilePosterSizes="100vw"
      clipDurationMs={2500}
      fadeDurationMs={800}
      loopSingleSource
      omitVideoUntilEnabled
      videoMediaQuery={hasResolvedViewport ? '(min-width: 761px)' : '(min-width: 99999px)'}
    />
  );
}
