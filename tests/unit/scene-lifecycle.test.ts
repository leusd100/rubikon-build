import { afterEach, describe, expect, it, vi } from 'vitest';
import { deferScene } from '../../app/components/deferScene';
import { mountLiveScene } from '../../app/components/mountLiveScene';
import { mountFooterScene } from '../../app/components/mountFooterScene';
import { SILENT } from '../../app/components/liveScenes';
import { FOOTER_SCENES, type FooterScene } from '../../app/components/footerScenes';

// Drive visibility, time and canvas availability independently. Playwright checks real pixels.
function sceneHost(hasContext = true) {
  vi.useFakeTimers();
  const button = Object.assign(new EventTarget(), { hidden: true, textContent: '' });
  const frames = new Map<number, FrameRequestCallback>();
  let id = 0;
  vi.stubGlobal('requestAnimationFrame', (next: FrameRequestCallback) => {
    frames.set(++id, next);
    return id;
  });
  vi.stubGlobal('cancelAnimationFrame', (key: number) => frames.delete(key));
  const tick = () => {
    const callbacks = Array.from(frames.values());
    frames.clear();
    for (const callback of callbacks) callback(performance.now() + 1000);
  };

  let intersect: (entries: { isIntersecting: boolean }[]) => void;
  let resize: () => void;
  const disconnect = vi.fn();
  vi.stubGlobal('IntersectionObserver', class {
    constructor(callback: typeof intersect) { intersect = callback; }
    observe = vi.fn();
    disconnect = disconnect;
  });
  vi.stubGlobal('ResizeObserver', class {
    constructor(callback: () => void) { resize = callback; }
    observe = vi.fn();
    disconnect = disconnect;
  });
  vi.stubGlobal('window', { devicePixelRatio: 3, setTimeout, clearTimeout });
  vi.stubGlobal('getComputedStyle', () => ({ backgroundColor: 'rgb(25, 30, 35)', getPropertyValue: () => '2px' }));
  vi.stubGlobal('Path2D', class { addPath = vi.fn(); });
  vi.stubGlobal('DOMMatrix', class {});
  const clearRect = vi.fn();
  const removed = vi.fn();
  const context = {
    ...SILENT, canvas: {}, clearRect, scale: vi.fn(), setTransform: vi.fn(),
    getImageData: () => ({ data: new Uint8ClampedArray(1024).fill(255) }),
  };
  vi.stubGlobal('document', {
    createElement: () => ({
      style: {}, setAttribute: vi.fn(), remove: removed, getContext: () => hasContext ? context : null,
    }),
  });
  const box = { top: 0, width: 12, height: 6 };
  const host = {
    dataset: {}, isConnected: true, appendChild: vi.fn(), insertBefore: vi.fn(),
    style: { setProperty: vi.fn(), removeProperty: vi.fn() },
    getBoundingClientRect: () => box, closest: () => ({ querySelector: () => button }),
  } as unknown as HTMLElement;
  const svg = {
    getBoundingClientRect: () => box, querySelectorAll: () => [{ getAttribute: () => 'M0 0' }],
  } as unknown as SVGSVGElement;
  const options = {
    page: '.metal-page', calm: false, lamp: { x: 600, y: 170, arc: null, hover: true, stopped: false },
    setLamp: vi.fn(), wake: vi.fn(), writeStopped: vi.fn(),
  };
  return {
    host, svg, options, button, frames, tick, clearRect, removed, disconnect,
    see: (...values: boolean[]) => intersect(values.map(isIntersecting => ({ isIntersecting }))),
    resize: (width: number) => { box.width = width; resize(); vi.advanceTimersByTime(150); },
  };
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('deferred scene loading', () => {
  it('uses the newest visibility report and releases the mounted scene', async () => {
    const { host, see, disconnect } = sceneHost();
    const load = vi.fn(async () => 'scene');
    const stop = vi.fn();
    const mount = vi.fn(() => stop);
    const dispose = deferScene(host, load, mount);
    see(true, false);
    expect(load).not.toHaveBeenCalled();
    see(false, true);
    await Promise.resolve();
    expect(disconnect).toHaveBeenCalled();
    expect(mount).toHaveBeenCalledWith('scene');
    dispose();
    expect(stop).toHaveBeenCalledOnce();
  });

  it('does not attach after unmount or when the optional import fails', async () => {
    const { host, see } = sceneHost();
    const mount = vi.fn();
    const dispose = deferScene(host, async () => 'late', mount);
    see(true);
    dispose();
    await Promise.resolve();
    const close = deferScene(host, () => Promise.reject(new Error('offline')), mount);
    see(true);
    await Promise.resolve();
    close();
    expect(mount).not.toHaveBeenCalled();
  });
});

describe('canvas lifetime', () => {
  it('keeps the original artwork when no drawing context is available', () => {
    const { host, svg, options } = sceneHost(false);
    expect(mountLiveScene(host, '.about-page > .team-about')).toBeUndefined();
    expect(mountFooterScene(host, svg, options)).toBeUndefined();
    expect(host.dataset.scene).toBeUndefined();
    expect(host.appendChild).not.toHaveBeenCalled();
    expect(host.insertBefore).not.toHaveBeenCalled();
  });

  it('swaps the still artwork only in view and cancels the last frame', () => {
    const { host, see, tick, frames, clearRect, removed } = sceneHost();
    const stop = mountLiveScene(host, '.metal-page > .cost-section');
    expect(clearRect).not.toHaveBeenCalled();
    see(false, true);
    expect(host.style.setProperty).toHaveBeenCalledWith('--scene', 'none');
    for (let i = 0; i < 30; i++) tick();
    expect(clearRect).toHaveBeenCalledTimes(30);
    see(true, false);
    expect(host.style.removeProperty).toHaveBeenCalledWith('--scene');
    expect(frames.size).toBe(0);
    see(true);
    stop!();
    expect(removed).toHaveBeenCalledOnce();
    expect(frames.size).toBe(0);
  });

  it('uses the concrete form underneath the moving stream', () => {
    const { host, see } = sceneHost();
    const stop = mountLiveScene(host, '.concrete-page > .cost-section');
    see(true);
    expect(host.style.setProperty).toHaveBeenCalledWith('--scene', 'var(--scene-form)');
    stop!();
    expect(host.style.removeProperty).toHaveBeenCalledWith('--scene');
  });

  it('pauses and resumes the footer, follows its arc and persists the manual choice', () => {
    const { host, svg, options, see, tick, frames, button, resize, removed } = sceneHost();
    const scene: FooterScene = { arc: [540, 168], back: vi.fn(), front: vi.fn() };
    const make = vi.spyOn(FOOTER_SCENES, '.metal-page').mockReturnValue(scene);
    const stop = mountFooterScene(host, svg, options);
    expect(button.hidden).toBe(false);
    see(true);
    expect(scene.back).toHaveBeenCalledOnce();
    expect(scene.front).toHaveBeenCalledTimes(60);
    expect(scene.front).toHaveBeenNthCalledWith(59, null, 1 / 60, expect.any(Number));
    expect(scene.front).toHaveBeenLastCalledWith(expect.anything(), 1 / 60, expect.any(Number));
    tick();
    expect(host.dataset.scene).toBe('playing');
    expect(options.lamp.x).toBe(540);
    expect(make.mock.calls[0][0].surface(1)).toBe(2);
    resize(12);
    expect(make).toHaveBeenCalledOnce();
    resize(15);
    expect(make).toHaveBeenCalledTimes(2);
    see(false);
    expect(host.dataset.scene).toBe('paused');
    expect(options.wake).toHaveBeenCalled();
    expect(frames.size).toBe(0);
    see(true);
    button.dispatchEvent(new Event('click'));
    expect(options.writeStopped).toHaveBeenCalledWith(true);
    expect(host.dataset.scene).toBe('still');
    expect(frames.size).toBe(0);
    button.dispatchEvent(new Event('click'));
    expect(options.writeStopped).toHaveBeenLastCalledWith(false);
    expect(frames.size).toBe(1);
    stop!();
    expect(button.hidden).toBe(true);
    expect(removed).toHaveBeenCalledTimes(2);
    expect(host.dataset.scene).toBeUndefined();
    expect(frames.size).toBe(0);
  });

  it('keeps a static frame after resizing with reduced motion', () => {
    const { host, svg, options, see, resize, frames, button } = sceneHost();
    const make = vi.spyOn(FOOTER_SCENES, '.metal-page').mockReturnValue({ opacity: 0.5, back: vi.fn() });
    const stop = mountFooterScene(host, svg, { ...options, calm: true });
    expect(make.mock.results[0].value.back).toHaveBeenCalledOnce();
    see(true);
    resize(17);
    expect(make).toHaveBeenCalledTimes(2);
    expect(host.dataset.scene).toBe('still');
    expect(button.hidden).toBe(true);
    expect(frames.size).toBe(0);
    stop!();
  });
});
