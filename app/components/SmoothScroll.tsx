'use client';

import { useEffect } from 'react';
import type Lenis from 'lenis';
import { startLenisLoop } from './lenisLoop';

// Large desktop/laptop viewports only. Reuses the same tier this codebase already treats
// as "roomy desktop" elsewhere (see the 1181px compact-contact-mode boundary in
// globals.css) rather than inventing a new breakpoint. Tablets — including landscape,
// which would otherwise slip under a narrower cutoff — and cramped laptop widths stay on
// native scroll deliberately: touch already has good native momentum scrolling, layering
// this on top of it fights the finger rather than helping (it's also why Lenis's own
// syncTouch default is off, not just this component's choice). Not a "for now" gap to
// close later so much as the intended shape — desktop pointer input benefits from
// smoothing in a way touch input doesn't.
const DESKTOP_QUERY = '(min-width: 1181px)';
const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';
// A mouse or a trackpad: the pointers that hover
const HOVER_QUERY = '(hover: hover) and (pointer: fine)';
/** How long after the page's last scroll step the pointer counts again */
const SCROLL_REST_MS = 120;
/** A scroll this soon after a wheel event is the wheel's; a mouse that moved this recently is not at rest */
const WHEEL_SCROLL_MS = 150;
/** What a press caught by the scroll shield is passed on to */
const CONTROLS = 'a[href], button, summary, label, input, select, textarea, [role="button"]';

/** The link a click went through, if any: the nearest `<a href>` on the event's path */
function anchorOf(event: Event) {
  return event
    .composedPath()
    .find((node): node is HTMLAnchorElement => node instanceof HTMLAnchorElement && Boolean(node.href));
}

// Lenis ends interpolation when rounded positions match. Approaching N + 0.5 from below can
// stall a fraction short forever, leaving lenis-smooth and its frame loop active at rest.
function anchorPosition(hash: string) {
  const target = document.getElementById(hash.slice(1));
  if (!target) return hash; // Preserve Lenis's #top fallback.
  const margin = Number.parseFloat(getComputedStyle(target).scrollMarginTop) || 0;
  const padding = Number.parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
  return Math.round(target.getBoundingClientRect().top + window.scrollY - margin - padding);
}

/**
 * A very restrained Lenis smooth-scroll layer, mounted sitewide (see app/layout.tsx) but
 * only active while the viewport matches DESKTOP_QUERY with a mouse or a trackpad
 * (HOVER_QUERY) and the user hasn't asked for reduced motion. Renders nothing and
 * touches no layout: no `wrapper`/`content` options are
 * passed, so Lenis smooths the real window/document scroll in place rather than faking
 * position on a wrapper element — sticky positioning, the native scrollbar, keyboard
 * scrolling, and scroll restoration all keep working. Lenis does not drive its own frame
 * loop (`autoRaf` is off: it asked for a frame on every display refresh, about 60 calls a
 * second, for as long as the page was open); lenisLoop.ts asks for frames only while a
 * wheel or an anchor scroll is being smoothed, so a page at rest requests none — this
 * component is the smoothing foundation only, nothing scroll-triggered. It also keeps a resting mouse from hovering what scrolls under it.
 */
export function SmoothScroll() {
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const desktopQuery = window.matchMedia(DESKTOP_QUERY);
    // A touch tablet in landscape is as wide as a laptop (iPad Pro 11″ 1194 px, 13″ 1366 px): only its pointer tells it
    // apart, and it stays on native scroll as the comment over DESKTOP_QUERY means it to (MO-03)
    const hoverQuery = window.matchMedia(HOVER_QUERY);
    const reducedMotionQuery = window.matchMedia(REDUCED_MOTION_QUERY);
    let lenis: Lenis | undefined;
    // Ends the frame loop and takes its wheel and click listeners off, once the instance they belong to is gone
    let stopLoop: (() => void) | undefined;
    // True from the moment we start importing 'lenis' until sync() next runs — guards
    // against sync() firing again (a media-query change) while the import is still in
    // flight and starting a second one, and against constructing an instance after the
    // page no longer wants one (viewport/motion preference changed mid-import) or after
    // this effect has already been cleaned up.
    let loading = false;
    let cancelled = false;

    // An A/B switch for comparing browsers (07.10, owner: Safari feels less smooth than Chrome and Firefox):
    // `?lenis=off` turns the smoothing off and `?lenis=on` back on, for the rest of the tab's session
    let forcedOff = false;
    try {
      const asked = new URLSearchParams(window.location.search).get('lenis');
      if (asked === 'off' || asked === 'on') window.sessionStorage.setItem('rubikon-lenis', asked);
      forcedOff = window.sessionStorage.getItem('rubikon-lenis') === 'off';
    } catch {
      // storage blocked: the default stands
    }
    const wanted = () => !forcedOff && desktopQuery.matches && hoverQuery.matches && !reducedMotionQuery.matches;
    const destroyLenis = () => {
      stopLoop?.();
      stopLoop = undefined;
      lenis?.destroy();
      lenis = undefined;
    };

    // A narrow window or reduced motion disables smoothing, but a resting mouse still needs the shield.
    let removeShield: (() => void) | undefined;
    const sync = () => {
      if (hoverQuery.matches) {
        removeShield ??= mountScrollShield();
      } else {
        removeShield?.();
        removeShield = undefined;
      }

      const shouldRun = wanted();

      if (shouldRun && !lenis && !loading) {
        loading = true;
        // Dynamically imported, not a static top-level import: this component is mounted
        // sitewide (app/layout.tsx), so a static import would ship and parse Lenis's JS on
        // every page load — including every viewport this never runs on. That parse/eval
        // cost was directly measured pushing /angary's LCP over budget under Lighthouse's
        // throttled mobile audit (Render Delay, the dominant LCP phase there, is exactly
        // where extra main-thread JS work shows up) even though shouldRun is false and
        // Lenis never actually constructs under that narrow emulated viewport — the tax was
        // just from the module existing in the bundle. Importing only once we already know
        // we're going to use it means non-qualifying viewports never pay for it at all.
        import('lenis').then(({ default: Lenis }) => {
          loading = false;
          if (cancelled || !wanted()) return;

          const instance = new Lenis({
            // Tuned live against Lenis's own 0.1 default: 0.12 read as fine on Home alone,
            // but felt too floaty once compared side-by-side against snappier values, so
            // settled here — enough inertia to read as smoothed, not enough to add
            // noticeable lag on a quick scroll. Higher = less smoothing/closer to native.
            lerp: 0.18,
            wheelMultiplier: 1,
            // Never smooth touch input — belt-and-suspenders, since this only ever mounts
            // above DESKTOP_QUERY with a mouse or a trackpad anyway.
            syncTouch: false,
            // A wheel over a modal (`aria-modal`: the fullscreen 3D on /angary) is left to the browser. Lenis took it on
            // the window and scrolled the page with `scrollTo`, which the modal's `overflow: hidden` on the body does not
            // stop: five wheel clicks over the 3D moved the page behind it 500 px (MO-01).
            prevent: (node) => node.getAttribute('aria-modal') === 'true',
            // Anchor/CTA scrolls (e.g. "Дивитися напрямки") are smoothed by onAnchor below, not by Lenis's own handler:
            // that one took every anchor click of the page, one page code had already handled included (MO-02).
            anchors: false,
            // Cancel any in-flight inertia before a link to another page, so a click never fights residual momentum.
            stopInertiaOnNavigate: true,
            // No frame loop of Lenis's own: it asked for a frame on every refresh, scrolling or not.
            // lenisLoop.ts drives `raf` instead, from a wheel or a click until the smoothing ends.
            autoRaf: false,
          });
          lenis = instance;
          // The wheel and onAnchor are what start the smoothing. Any other code that calls this instance's `scrollTo`
          // must call `wake()` of this loop too, or the loop stays asleep until the next wheel or click.
          const loop = startLenisLoop(instance);
          // The frame a wake asks for runs after the event has been dispatched, so Lenis has acted on it by then
          // (`isScrolling` is 'smooth'), whatever the order of the listeners. Capture, so the wake still runs when page
          // code stops the event's propagation.
          const wake = () => loop.wake();
          // A click on an anchor of this page glides to its target, as Lenis's `anchors: true` did — but not one page
          // code has taken over (preventDefault: ScopeLink's «Обсязі робіт» opens its step and lands the tabs under
          // the header; Lenis carried them 98 px above the window), nor one the browser takes elsewhere (Cmd/Ctrl/
          // Shift: a new tab or window; Lenis scrolled this page too). The default is left alone, so the hash and the
          // history entry are the browser's as before. On the window, in the bubble phase, as Lenis's own was: page
          // code has had the click by then (React's listeners and the document's included).
          const onAnchor = (event: MouseEvent) => {
            if (event.defaultPrevented || event.button !== 0) return;
            if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
            const link = anchorOf(event);
            if (!link?.hash || link.host !== window.location.host || link.pathname !== window.location.pathname) return;
            instance.scrollTo(anchorPosition(decodeURIComponent(link.hash)));
            loop.wake();
          };
          // A HOME scope press already guides the native window to its drawing. Cancel only the old
          // wheel destination first; otherwise the next Lenis frame pulls that native scroll back.
          // Capture runs before ProofContour's existing scope listener; no second scroll or loop.
          const onScopePress = (event: Event) => {
            const detail = (event as CustomEvent<{ part: string | null; sticky: boolean }>).detail;
            if (detail?.sticky && detail.part && instance.isScrolling === 'smooth') {
              instance.stop();
              instance.start();
            }
          };
          window.addEventListener('hv2:scope-focus', onScopePress, { capture: true });
          window.addEventListener('wheel', wake, { capture: true, passive: true });
          window.addEventListener('click', onAnchor);
          stopLoop = () => {
            window.removeEventListener('hv2:scope-focus', onScopePress, { capture: true });
            window.removeEventListener('wheel', wake, { capture: true });
            window.removeEventListener('click', onAnchor);
            loop.destroy();
          };
        }).catch(() => {
          // The chunk failed to load: native scrolling stays, and the next viewport or motion change may try again.
          loading = false;
        });
      } else if (!shouldRun && lenis) {
        destroyLenis();
      }
    };

    sync();
    desktopQuery.addEventListener('change', sync);
    hoverQuery.addEventListener('change', sync);
    reducedMotionQuery.addEventListener('change', sync);

    return () => {
      cancelled = true;
      removeShield?.();
      desktopQuery.removeEventListener('change', sync);
      hoverQuery.removeEventListener('change', sync);
      reducedMotionQuery.removeEventListener('change', sync);
      destroyLenis();
    };
  }, []);

  return null;
}

// While the page scrolls under a resting mouse, nothing under the pointer takes :hover. The browser re-hit-tests a
// resting pointer as the page moves, so the rows, cards and sheets passing under it lit up one after another (and a
// lit factor retitled its drawing) all the way down a page (07.10). A transparent shield over the page (not the
// header) takes the pointer for the scroll's duration — one fixed box shown and hidden, nothing under it restyled.
// Only a wheel or a trackpad raises it, and only while the mouse rests: a scroll from a link, a key or a script, or
// one with the mouse on the move, leaves the pointer alone. It goes the moment the mouse really moves, a button goes
// down, or SCROLL_REST_MS after the page's last scroll step; with a button held (a drag selecting text) it never
// shows. A click that lands on it (the page had only just stopped under a pointer that never moved) is passed on to
// the link or button under the pointer.
function mountScrollShield() {
  const root = document.documentElement;
  const shield = document.createElement('div');
  shield.className = 'scroll-shield';
  shield.setAttribute('aria-hidden', 'true');
  document.body.appendChild(shield);
  let timer = 0;
  let lastScroll = -Infinity;
  let pressed = false;
  let lastWheel = -Infinity;
  let lastMove = -Infinity;
  let caught: { control: HTMLElement | null; x: number; y: number; id: number } | null = null;
  const release = () => {
    if (!timer) return;
    window.clearTimeout(timer);
    timer = 0;
    delete root.dataset.scrollStill;
  };
  // A long glide only updates its deadline. Keep one timer until the last step has been quiet for 120 ms.
  const checkRest = () => {
    const remaining = SCROLL_REST_MS - (performance.now() - lastScroll);
    if (remaining > 0) timer = window.setTimeout(checkRest, Math.ceil(remaining));
    else release();
  };
  const onWheel = (event: WheelEvent) => {
    // (ctrl + wheel is a zoom, not a scroll)
    if (!event.ctrlKey) lastWheel = performance.now();
  };
  const onScroll = () => {
    const now = performance.now();
    if (!timer) {
      if (pressed || now - lastWheel > WHEEL_SCROLL_MS || now - lastMove < WHEEL_SCROLL_MS) return;
      root.dataset.scrollStill = '';
      timer = window.setTimeout(checkRest, SCROLL_REST_MS);
    }
    lastScroll = now;
  };
  // The browser's own re-hit-test after a scroll comes as a move that went nowhere: only a real one counts
  const onMove = (event: PointerEvent) => {
    if (event.pointerType !== 'mouse' || (event.movementX === 0 && event.movementY === 0)) return;
    lastMove = performance.now();
    release();
  };
  const onDown = (event: PointerEvent) => {
    pressed = true;
    const onShield = event.target === shield;
    release();
    if (!onShield || event.button !== 0) return;
    const under = document.elementFromPoint(event.clientX, event.clientY);
    caught = { control: under?.closest<HTMLElement>(CONTROLS) ?? null, x: event.clientX, y: event.clientY, id: event.pointerId };
  };
  const onUp = (event: PointerEvent) => {
    pressed = false;
    const press = caught;
    caught = null;
    if (!press?.control || event.type !== 'pointerup' || event.pointerId !== press.id) return;
    if (Math.hypot(event.clientX - press.x, event.clientY - press.y) > 6) return;
    press.control.focus({ preventScroll: true });
    press.control.click();
  };
  window.addEventListener('wheel', onWheel, { passive: true, capture: true });
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('pointermove', onMove, { passive: true });
  window.addEventListener('pointerdown', onDown, { passive: true });
  window.addEventListener('pointerup', onUp, { passive: true });
  window.addEventListener('pointercancel', onUp, { passive: true });
  return () => {
    window.removeEventListener('wheel', onWheel, { capture: true });
    window.removeEventListener('scroll', onScroll);
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerdown', onDown);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', onUp);
    release();
    shield.remove();
  };
}
