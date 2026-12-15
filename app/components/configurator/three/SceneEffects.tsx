'use client';

import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import type { MaterialKey, ThreeSceneModel } from '../../../lib/configurator/threeSceneModel';
import type { LayerTransitionStyle } from '../useLayerLifecycle';
import { useBuildProgress } from './useBuildProgress';
import { disposeSharedResources, sharedBraceMaterial, sharedMaterial } from './sceneResources';

/** frameloop="demand" renders nothing until asked. Any change to the model must therefore
 *  explicitly request a frame, or the canvas would keep showing the previous configuration. */
export function InvalidateOnChange({ scene }: Readonly<{ scene: ThreeSceneModel }>) {
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    invalidate();
  }, [scene, invalidate]);
  return null;
}

/** `disposeSharedResources` as the view closes. Inside the Canvas for its renderer; R3F has stopped drawing by then (its
 *  unmount marks the root inactive first), and the context is still there for the GPU side to be freed — R3F forces it
 *  lost 500 ms later. */
export function SharedResourceRelease() {
  const gl = useThree((s) => s.gl);
  useEffect(() => () => disposeSharedResources(gl), [gl]);
  return null;
}

/** How long a lost context may stay lost, with the page on screen, before the 3D gives way to the drawing */
const CONTEXT_RESTORE_GRACE_MS = 3000;

/**
 * A lost WebGL context (a GPU reset, memory pressure, a phone letting the page's GPU go in the background). Three
 * rebuilds its own state when the browser gives the context back, but frameloop="demand" draws nothing until asked, so
 * the field stayed empty until the next change (27.10, GL-03): the frame is asked for here. A context still lost after
 * CONTEXT_RESTORE_GRACE_MS on screen is a renderer failure like any other (`onLost`, the drawing). Hidden time does not
 * count: a phone gives a backgrounded page its context back as the page is shown again.
 */
export function ContextLossRecovery({ onLost }: Readonly<{ onLost: (error: Error) => void }>) {
  const gl = useThree((s) => s.gl);
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    const canvas = gl.domElement;
    let lost = false;
    let timer: number | undefined;
    const wait = () => {
      window.clearTimeout(timer);
      if (!lost || document.visibilityState === 'hidden') return;
      timer = window.setTimeout(() => onLost(new Error('WebGL context lost and not restored')), CONTEXT_RESTORE_GRACE_MS);
    };
    const handleLost = () => {
      lost = true;
      wait();
    };
    // after three's own handler, which was added with the renderer: its state is rebuilt by the time this asks to draw
    const handleRestored = () => {
      lost = false;
      window.clearTimeout(timer);
      invalidate();
    };
    canvas.addEventListener('webglcontextlost', handleLost);
    canvas.addEventListener('webglcontextrestored', handleRestored);
    document.addEventListener('visibilitychange', wait);
    return () => {
      window.clearTimeout(timer);
      canvas.removeEventListener('webglcontextlost', handleLost);
      canvas.removeEventListener('webglcontextrestored', handleRestored);
      document.removeEventListener('visibilitychange', wait);
    };
  }, [gl, invalidate, onLost]);
  return null;
}

/** Two frames, not one: the first may already be under way when the draw it waits for was only just requested. */
function afterTwoFrames(callback: (value: void) => void) {
  requestAnimationFrame(() => requestAnimationFrame(() => callback()));
}

/**
 * Phase 3F.1 — test-only render/compositor synchronisation, root-caused during Phase 3F's own
 * visual-regression work: a screenshot taken immediately after `invalidate()` can capture a STALE
 * browser-compositor frame even though the underlying WebGL framebuffer already holds the correct,
 * newly-rendered pixels (confirmed directly via `gl.readPixels` under Playwright, which read the
 * exact new value while `toHaveScreenshot()` on the same page kept matching the OLD baseline byte-
 * for-byte). Screenshot APIs (Playwright's, and Chrome DevTools Protocol's `Page.captureScreenshot`
 * underneath it) read from the compositor, not from WebGL's own drawing buffer — and a
 * `frameloop="demand"` canvas that only repaints on `invalidate()` does not reliably trigger enough
 * repaint/composite cycles on its own for the compositor to have caught up by the time a screenshot
 * is requested right after.
 *
 * `invalidateAndWaitForFrame()` fixes exactly that ordering: it (1) waits for a genuine R3F render
 * to actually happen (via `useFrame`, which frameloop="demand" only calls during a real triggered
 * render — never a busy-poll), THEN (2) waits two further animation frames so the browser's own
 * compositor has a chance to pick up the new canvas content before resolving. Nothing here adds a
 * continuous render loop: outside of an explicit call, this component does no work at all.
 *
 * Test/dev only — `process.env.NODE_ENV === 'production'` skips mounting the global entirely, so
 * this never ships as product-visible surface area. No renderer internals are exposed beyond the
 * one method a screenshot test actually needs.
 */
export function TestRenderSyncAPI() {
  const invalidate = useThree((s) => s.invalidate);
  const pendingRef = useRef<Array<() => void>>([]);

  useFrame(() => {
    if (pendingRef.current.length === 0) return;
    const resolvers = pendingRef.current;
    pendingRef.current = [];
    for (const resolve of resolvers) resolve();
  });

  useEffect(() => {
    if (process.env.NODE_ENV === 'production') return;
    const api = {
      invalidateAndWaitForFrame: () =>
        new Promise<void>((resolve) => {
          pendingRef.current.push(() => afterTwoFrames(resolve));
          invalidate();
        }),
    };
    const w = window as unknown as { __HANGAR_3D_TEST_API__?: typeof api };
    w.__HANGAR_3D_TEST_API__ = api;
    return () => {
      delete w.__HANGAR_3D_TEST_API__;
    };
  }, [invalidate]);

  return null;
}

/**
 * Drives one shared material's opacity from a layer's build-up progress — the opacity half of
 * Phase 3B's visual vocabulary (foundation, secondary structure, walls, roof, gates: "opacity /
 * reveal", per the brief). Renders nothing itself; every mesh using `materialKey` already reads
 * this same cached instance, so one driver per key animates all of them in lockstep with zero
 * extra material allocation.
 *
 * `frame-primary` (columns/rafters) deliberately has NO driver: those two roles are animated by
 * growth (see AnimatedStrut in StructureMeshes), where a zero-length box is already invisible — opacity would
 * be redundant, and columns/rafters share one material instance so mutating its opacity would
 * incorrectly apply to both at once even though they run on independently offset timings.
 */
export function MaterialOpacityDriver({ materialKey, layer }: Readonly<{ materialKey: MaterialKey | 'brace'; layer: LayerTransitionStyle }>) {
  const progressRef = useBuildProgress(layer);
  useFrame(() => {
    const material = materialKey === 'brace' ? sharedBraceMaterial() : sharedMaterial(materialKey);
    const p = progressRef.current;
    const settled = p >= 1;
    if (material.transparent !== !settled) material.transparent = !settled;
    material.opacity = settled ? 1 : p;
  });
  return null;
}

/**
 * Phase 3C — applies the selected wall/roof colour presets (materialPresets.ts) to the SAME
 * cached material instances `sharedMaterial` already hands out, rather than creating new ones:
 * mutating `.color` in place preserves the shared-instance identity the build-up opacity drivers
 * (`MaterialOpacityDriver`) depend on, costs zero new allocations, and needs no geometry rebuild.
 *
 * Deliberately its own tiny component rather than a `useEffect` inside `ThreeHangarView`'s own
 * body: mutating a material needs no Canvas context by itself, but making the change actually
 * VISIBLE under `frameloop="demand"` needs `invalidate()`, which only exists inside `<Canvas>`'s
 * own React tree — calling `useThree` from `ThreeHangarView`'s body (the component that RENDERS
 * Canvas, not a child of it) is exactly the mistake that threw "Hooks can only be used within
 * the Canvas component!" earlier this project (see SettlingSlab's own doc comment) — same fix
 * shape here, applied before repeating it.
 */
export function MaterialColorSync({ wallColor, roofColor, wallSandwichColor = wallColor, roofSandwichColor = roofColor }: Readonly<{
  wallColor: string;
  roofColor: string;
  /** A sandwich panel's own colour (/angary, 10.10); the research screen's presets paint both systems alike */
  wallSandwichColor?: string;
  roofSandwichColor?: string;
}>) {
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    // Phase 3F: both cladding-system variants set unconditionally, every time — only one of each
    // pair is ever actually rendered for a given `envelope.wallSystem`/`roofSystem` (see
    // MaterialKey's own doc comment), so there is no need to branch on which is active; setting
    // both keeps this in sync regardless, with no conditional logic to get out of step.
    sharedMaterial('wall-profiled').color.set(wallColor);
    sharedMaterial('wall-sandwich').color.set(wallSandwichColor);
    sharedMaterial('roof-profiled').color.set(roofColor);
    sharedMaterial('roof-sandwich').color.set(roofSandwichColor);
    invalidate();
  }, [wallColor, roofColor, wallSandwichColor, roofSandwichColor, invalidate]);
  return null;
}
