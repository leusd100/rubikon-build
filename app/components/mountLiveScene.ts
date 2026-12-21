import { SCENES, SILENT } from './liveScenes';
import type { SceneBlock } from './SiteScenes';

const WIDTH = 760;
const HEIGHT = 430;
/** After a long frame the particles carry on instead of jumping */
const LONGEST_STEP = 1 / 20;
const WARM_UP_STEPS = 240;
/** One slice of the warm-up, in wall time whatever the CPU: well under the 50 ms of a long task (a step is usually well under 1 ms) */
const WARM_UP_SLICE_MS = 8;

export function mountLiveScene(block: HTMLElement, selector: SceneBlock) {
  const { make, replaces } = SCENES[selector];
  const scene = make();
  const canvas = document.createElement('canvas');
  const ratio = Math.min(2, window.devicePixelRatio || 1);
  canvas.className = 'live-scene';
  canvas.setAttribute('aria-hidden', 'true');
  canvas.width = WIDTH * ratio;
  canvas.height = HEIGHT * ratio;
  const context = canvas.getContext('2d');
  if (!context) return;
  context.scale(ratio, ratio);
  context.lineCap = 'round';
  block.appendChild(canvas);
  const inks = () => {
    const [r, g, b] = getComputedStyle(block).backgroundColor.match(/\d+/g)!.map(Number);
    const dark = r + g + b < 380;
    return dark ? { ink: '#F5F2EB', copper: '#C98A5E', dark } : { ink: '#25282A', copper: '#A0522A', dark };
  };
  let frame = 0, last = 0, count = 0, time = 0, colours = inks(), warmed = 0, slice = 0;
  const tick = (now: number) => {
    const dt = Math.min(LONGEST_STEP, (now - last) / 1000 || 0);
    last = now;
    time += dt;
    if (++count % 30 === 0) colours = inks();
    context.clearRect(0, 0, WIDTH, HEIGHT);
    scene.step(context, dt, time, colours);
    frame = requestAnimationFrame(tick);
  };
  const restore = () => {
    for (const property of [replaces, scene.still?.[0]]) if (property) block.style.removeProperty(property);
  };
  const observer = new IntersectionObserver((entries) => {
    cancelAnimationFrame(frame);
    frame = 0;
    // off the screen, or a width without the scene (the canvas goes with it): the block has its still picture back
    if (!entries.at(-1)?.isIntersecting) {
      restore();
      return;
    }
    if (replaces) block.style.setProperty(replaces, 'none');
    if (scene.still) block.style.setProperty(...scene.still);
    last = performance.now();
    frame = requestAnimationFrame(tick);
  // a block right after the hero starts exactly at the fold, and touching the edge counts as in view
  }, { rootMargin: '0px 0px -2px 0px' });
  // It comes up already running, not from an empty sky. The warm-up only moves the particles: drawn into the canvas, which
  // the first frame clears anyway, it was one task of 136–711 ms on a desktop right after hydration (DebugBear 22.11; PSI
  // /pro-nas 491–1299 ms; 216 000 strokes there). So it draws into nothing, in slices short of a long task, and the block
  // is watched once it is done. Same steps and random numbers; until then the block keeps its still picture.
  const warmUp = () => {
    const until = performance.now() + WARM_UP_SLICE_MS;
    while (warmed < WARM_UP_STEPS && performance.now() < until) {
      time += 1 / 30;
      scene.step(SILENT, 1 / 30, time, colours);
      warmed += 1;
    }
    if (warmed < WARM_UP_STEPS) slice = window.setTimeout(warmUp, 0);
    else observer.observe(canvas);
  };
  warmUp();
  return () => {
    window.clearTimeout(slice);
    observer.disconnect();
    cancelAnimationFrame(frame);
    canvas.remove();
    restore();
  };
}
