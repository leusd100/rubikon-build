'use client';

import { useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';

const HEADER_THRESHOLD = 32;

/**
 * One header model on every page and at every width (PDO-18; «Збалансована», owner 21.10): over the first screen the
 * header lies on the picture (`top`, 92 % graphite), and after 32 px of scroll it turns solid (`scrolled`). The grain hero
 * (main.grain-page — /zernoskhovyshcha and /planner-preview) has the same two states; only its picture is framed under the
 * header on wide screens, in CSS (globals.css, «One header model»). Until 21.10 /zernoskhovyshcha alone kept a 90 % band
 * with blur on scroll as well, by its path, while /planner-preview — the same page — turned solid.
 */
export function HeroHeaderState() {
  const marker = useRef<HTMLSpanElement>(null);
  const pathname = usePathname();

  useEffect(() => {
    const target = marker.current;
    if (!target) return;
    const root = document.documentElement;
    const update = () => {
      const state = window.scrollY > HEADER_THRESHOLD ? 'scrolled' : 'top';
      if (root.dataset.heroHeader !== state) root.dataset.heroHeader = state;
    };
    update();
    // Read the current position on crossings only. A queued report can outlive a rapid return to the top.
    const observer = new IntersectionObserver(update);
    observer.observe(target);
    return () => {
      observer.disconnect();
      delete root.dataset.heroHeader;
    };
  }, [pathname]);

  // Outside the fixed header so the marker scrolls with the document, without taking up space.
  return <span ref={marker} aria-hidden="true" style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: HEADER_THRESHOLD, pointerEvents: 'none' }} />;
}
