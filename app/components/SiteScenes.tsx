'use client';

import { useEffect } from 'react';
import { useFooterSignatureLife } from './FooterSignatureLife';
import { deferScene } from './deferScene';

const BLOCKS = [
  '.metal-page > .cost-section',
  '.concrete-page > .cost-section',
  '.grain-page > .cost-section',
  '.angary-page > .angary-cost',
  '.roofing-page > .direction-entry',
  '.process-page > .proc-terms',
  '.about-page > .team-about',
  '.directions-page > .dhow',
] as const;

export type SceneBlock = typeof BLOCKS[number];

export function SiteScenes() {
  useFooterSignatureLife();

  useEffect(() => {
    if (!window.matchMedia('(min-width: 1181px)').matches || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    for (const selector of BLOCKS) {
      const block = document.querySelector<HTMLElement>(selector);
      if (block) {
        return deferScene(block, () => import('./mountLiveScene'), ({ mountLiveScene }) => mountLiveScene(block, selector));
      }
    }
  }, []);

  return null;
}
