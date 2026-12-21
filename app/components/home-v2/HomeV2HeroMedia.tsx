'use client';

import { useSyncExternalStore } from 'react';
import { DirectionHeroVideo } from '../DirectionHeroVideo';
import { useViewportVariant } from '../../hooks/useViewportVariant';

// HOME v2. Desktop and tablet keep the existing footage; ≤760 px gets one still instead of the 2.6 MB
// phone montage. Owner selected photo A, «Каркас і простір», on 03.11.
// This is a generated illustration, not a completed RUBIKON project. HOME keeps «Ілюстрація».
const STATIC_QUERY = '(max-width: 760px)';
const HERO_STATIC_SRC = '/media/home-v2/concepts/hero-frame-photo-v1-1024w.c735669a.webp';
const HERO_STATIC_SRCSET = '/media/home-v2/concepts/hero-frame-photo-v1-480w.56dee54d.webp 480w, /media/home-v2/concepts/hero-frame-photo-v1-768w.d8b7e3a1.webp 768w, /media/home-v2/concepts/hero-frame-photo-v1-1024w.c735669a.webp 1024w';

const HERO_AVIF_SRCSET = '/media/home-v2/concepts/hero-frame-photo-v1-480w.45b0ce61.avif 480w, /media/home-v2/concepts/hero-frame-photo-v1-768w.aeadd46b.avif 768w, /media/home-v2/concepts/hero-frame-photo-v1-1024w.212d3dcb.avif 1024w';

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
  // Server snapshot = not static: the SSR markup is the video component, whose ≤760 poster IS the still,
  // so a phone selects the same responsive source before and after hydration. The preload must use that
  // srcset too: a fixed 752w preload made DPR-1 phones fetch both 752w and 480w on the first visit.
  const isStatic = useSyncExternalStore(subscribe, () => window.matchMedia(STATIC_QUERY).matches, () => false);

  if (isStatic) {
    return (
      <picture>
        <source type="image/avif" srcSet={HERO_AVIF_SRCSET} sizes="100vw" />
        <img
          className="direction-hero-poster hv2-hero-still"
          src={HERO_STATIC_SRC}
          srcSet={HERO_STATIC_SRCSET}
          sizes="100vw"
          width={1024}
          height={1536}
          alt=""
          aria-hidden="true"
          loading="eager"
          fetchPriority="high"
          decoding="async"
          style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}
        />
      </picture>
    );
  }

  const tablet = variant === 'tablet';
  return (
    <DirectionHeroVideo
      key={`${variant}-${hasResolvedViewport}`}
      sources={tablet ? ['/media/about/home-tablet-montage-v3.mp4'] : desktopSources}
      poster={tablet ? '/media/about/home-tablet-poster.webp' : '/media/about/straight-line-poster.webp'}
      mobilePoster={HERO_STATIC_SRC}
      mobilePosterAvifSrcSet={HERO_AVIF_SRCSET}
      mobilePosterSrcSet={HERO_STATIC_SRCSET}
      mobilePosterSizes="100vw"
      clipDurationMs={2500}
      fadeDurationMs={800}
      loopSingleSource
      videoMediaQuery={hasResolvedViewport ? '(min-width: 761px)' : '(min-width: 99999px)'}
    />
  );
}
