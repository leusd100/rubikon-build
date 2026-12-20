import { useEffect } from 'react';
import { deferScene } from './deferScene';

// What moves on the footer's embossed RUBIKON (owner 08–09.11):
// - the lamp: where a mouse moves over the footer, a point light rakes the letters (FooterSignature's lamp pass). Only a
//   fine pointer and motion allowed, as MaterialLight; a phone keeps the band of light that crosses the word once (motion.css).
// - on the eight pages with a live scene of their own, that scene plays on the word (footerScenes.ts), continuously while
//   the word is on the screen and paused off it, from 1181 px as the page scenes (SiteScenes.tsx) — owner 09.11: «безперервно,
//   як і було». The home page shows all eight in turn; the 404 page lowers the word's missing O into place. With reduced
//   motion one still frame, without the play. Nothing is fetched on the other pages.

/** The pages with a footer scene, as selectors on their <main>: the keys of FOOTER_SCENES and the list globals.css lifts the
    word on (tests/unit/footer-scenes.test.ts holds the three equal) */
export const FOOTER_SCENE_PAGES = [
  '.roofing-page', '.metal-page', '.concrete-page', '.grain-page', '.process-page', '.angary-page', '.about-page', '.directions-page',
  '[data-home]', '.not-found-page',
] as const;
const DESKTOP = '(min-width: 1181px)';
/** The lamp's z over the letters: low for the arc, so the light falls on the letters around it */
const LAMP_Z = 46;
const ARC_Z = 22;
/** The visitor's «Зупинити рух», kept for the next pages and visits */
const STOPPED_KEY = 'rubikon-footer-motion';
const readStopped = () => {
  try {
    return window.localStorage.getItem(STOPPED_KEY) === 'off';
  } catch {
    return false;
  }
};
const writeStopped = (stopped: boolean) => {
  try {
    if (stopped) window.localStorage.setItem(STOPPED_KEY, 'off');
    else window.localStorage.removeItem(STOPPED_KEY);
  } catch {
    // storage may be off: the choice then lasts this page
  }
};

export function useFooterSignatureLife() {
  useEffect(() => {
    const stage = document.querySelector<HTMLElement>('.footer-signature-stage');
    const svg = stage?.querySelector<SVGSVGElement>('svg.footer-signature');
    const point = svg?.querySelector('#footer-signature-lamp');
    const footer = stage?.closest('footer');
    if (!stage || !svg || !point || !footer) return;
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const fine = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    const cleanups: Array<() => void> = [];
    // «Зупинити рух» stops the scene at a still frame and the lamp with it (WCAG 2.2.2: moving content longer than 5 s)

    // ——— the lamp ———
    const lamp = { stopped: readStopped(), x: 700, y: 150, tx: 700, ty: 150, hover: false, arc: null as [number, number] | null, frame: 0 };
    const setLamp = () => {
      point.setAttribute('x', lamp.x.toFixed(1));
      point.setAttribute('y', lamp.y.toFixed(1));
      point.setAttribute('z', String(lamp.arc ? ARC_Z : LAMP_Z));
      if (lamp.hover || lamp.arc) svg.dataset.lamp = lamp.arc ? 'arc' : 'on';
      else delete svg.dataset.lamp;
    };
    const glide = () => {
      lamp.frame = 0;
      const [tx, ty] = lamp.arc ?? [lamp.tx, lamp.ty];
      const ease = lamp.arc ? .5 : .14;
      lamp.x += (tx - lamp.x) * ease;
      lamp.y += (ty - lamp.y) * ease;
      setLamp();
      if (Math.abs(tx - lamp.x) > .3 || Math.abs(ty - lamp.y) > .3) lamp.frame = requestAnimationFrame(glide);
    };
    const wake = () => {
      if (!lamp.frame) lamp.frame = requestAnimationFrame(glide);
    };
    if (fine && !calm) {
      const move = (event: PointerEvent) => {
        if (event.pointerType !== 'mouse' || lamp.stopped) return;
        const toSvg = svg.getScreenCTM()?.inverse();
        if (!toSvg) return;
        const at = new DOMPoint(event.clientX, event.clientY).matrixTransform(toSvg);
        // anywhere over the footer the light stays near the word: above it it rakes, below it it grazes
        lamp.tx = at.x;
        lamp.ty = Math.max(90, Math.min(260, at.y));
        if (!lamp.hover) {
          lamp.hover = true;
          lamp.x = lamp.tx;
          lamp.y = lamp.ty;
        }
        wake();
      };
      const leave = () => {
        lamp.hover = false;
        setLamp();
      };
      footer.addEventListener('pointermove', move);
      footer.addEventListener('pointerleave', leave);
      cleanups.push(() => {
        footer.removeEventListener('pointermove', move);
        footer.removeEventListener('pointerleave', leave);
        cancelAnimationFrame(lamp.frame);
      });
    }

    // ——— the scene ———
    const page = FOOTER_SCENE_PAGES.find((key) => document.querySelector(`main${key}`));
    if (page && window.matchMedia(DESKTOP).matches) {
      cleanups.push(deferScene(footer, () => import('./mountFooterScene'), ({ mountFooterScene }) =>
        mountFooterScene(stage, svg, { page, calm, lamp, setLamp, wake, writeStopped })));
    }

    return () => {
      cleanups.forEach((cleanup) => cleanup());
    };
  }, []);
}
