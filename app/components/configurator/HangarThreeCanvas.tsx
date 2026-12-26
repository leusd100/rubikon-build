import { Suspense, lazy } from 'react';
import type { HangarDomainModel } from '../../lib/configurator/domainModel';
import { ridgeHeightM } from '../../lib/configurator/parametricModel';
import { previewDescription } from './sheetLabels';
import { ThreeDimensionOverlay } from './three/ThreeDimensionOverlay';
import { ThreeErrorBoundary } from './three/ThreeErrorBoundary';
import { roofPresetColor, wallPresetColor, type RoofPresetId, type WallPresetId } from './three/materialPresets';
import { SHEET_ROOF_COLOR, SHEET_ROOF_SANDWICH_COLOR, SHEET_WALL_COLOR, SHEET_WALL_SANDWICH_COLOR } from './three/materials';

// Lazily imported so `three` and `@react-three/fiber` stay out of the initial page entirely. The
// import only fires when this component actually renders <ThreeHangarView>, i.e. after the user
// asks for 3D — verified in tests/e2e by asserting no three-* request before the click.
const ThreeHangarView = lazy(() => import('./three/ThreeHangarView'));

function ThreeLoading() {
  // Occupies the canvas slot exactly, so switching modes never shifts the surrounding layout.
  return (
    <output className="hc-preview-loading">
      <span className="hc-preview-loading-bar" aria-hidden="true" />
      <span>Завантаження 3D…</span>
    </output>
  );
}

function previewMaxDpr(isMobile: boolean, isFullscreen: boolean) {
  if (isMobile) return 1.5;
  return isFullscreen ? 3 : 2;
}

/**
 * The Canvas is mounted only while 3D is the active mode, so switching back to Technical
 * unmounts it and the next switch to 3D builds a fresh WebGL context. That was investigated as
 * a performance defect and the answer is: LEAVE IT. Recorded here because the investigation was
 * expensive and the wrong conclusion is very easy to reach from CI numbers.
 *
 * Measured on real hardware (Apple M1, ANGLE Metal, hardware WebGL), repeat Technical -> 3D:
 *
 *   first real frame        median 115 ms   (93-122 over 8 runs)
 *   fully settled           median 172 ms   (144-181)
 *   main thread blocked     median  62 ms   (51-64)
 *
 * That is inside the product target of <200 ms with no long tail and no bimodality.
 *
 * The SAME measurement under Playwright's headless Chromium reports a 1.3-1.7 s main-thread
 * block on every switch, and a 0.8-1.4 s "intermittent tail". Both are artefacts of the test
 * environment, not of this code. A CPU profile of that block is 1529 ms of `(program)` (native
 * driver work) plus 89 ms of `getProgramInfoLog` — Three blocking synchronously while the driver
 * links the 7 shader programs a new context cannot inherit. Headless Chromium renders through a
 * software GL where `KHR_parallel_shader_compile` is UNAVAILABLE, so that link has to block; on
 * the M1 the same extension IS available and the driver compiles off-thread, which is the whole
 * difference between 1.5 s and 62 ms.
 *
 * So: do not "fix" this from a CI timing, and do not keep the Canvas mounted to chase it. Keeping
 * it mounted would trade a 62 ms cost for a permanently resident WebGL context, a hidden scene
 * that must be provably paused, and the loss of the guarantee that a visitor who never opens 3D
 * pays nothing for it.
 *
 * What IS real, and accepted: one WebGL context per switch, each rebuild costing the 62 ms above.
 * R3F forces the old one lost as its Canvas goes, which frees its GPU side, but that is all it
 * does: the browser does NOT reclaim the rest (27.10, GL-04 — the old note here said it did). The
 * shared geometries, materials and textures held every closed renderer, its lost context and its
 * detached canvas — 8 opens, 8 live contexts after GC. ThreeHangarView now disposes them as it
 * closes (`disposeSharedResources`), and at most the last closed renderer stays, until the next.
 */
export function HangarThreeCanvas({
  domain,
  onSheet,
  isMobile,
  isFullscreen,
  wallPreset,
  roofPreset,
  showScaleFigure,
  overlayInsetPx,
  toolsInsetPx,
  descriptionId,
  onError,
  onOverlayInset,
}: Readonly<{
  domain: HangarDomainModel;
  onSheet: boolean;
  isMobile: boolean;
  isFullscreen: boolean;
  wallPreset: WallPresetId;
  roofPreset: RoofPresetId;
  showScaleFigure: boolean;
  overlayInsetPx: number;
  toolsInsetPx: number;
  descriptionId: string;
  onError: () => void;
  onOverlayInset: (px: number) => void;
}>) {
  // The HTML readout needs only the ridge height while the renderer and scene builder load.
  const { widthM, lengthM, eaveHeightM } = domain.dimensions;
  const ridgeM = ridgeHeightM(widthM, eaveHeightM, domain.roof.pitchDeg);
  const inPageSheet = onSheet && !isFullscreen;
  return (
    <div className="hc-preview-canvas">
      <ThreeErrorBoundary onError={onError}>
        <Suspense fallback={<ThreeLoading />}>
          <ThreeHangarView
            domain={domain}
            // Mobile keeps the geometry identical and only lowers presentation density —
            // no separate mobile building model.
            shadows={!isMobile}
            // Phase 3F §14 — the fullscreen quality tier. Same Canvas, same mount, same scene the
            // whole time (this is one JSX subtree regardless of `isFullscreen`;
            // `FullscreenPreviewFrame` only repositions it — see that component's own doc comment
            // for why a second Canvas/WebGL context was explicitly rejected) — only these two
            // presentation props change when the user asks for fullscreen, both already reactive
            // props R3F/Three re-read on change rather than baking in at creation (see
            // SceneLighting's own `ShadowMapResize`-equivalent effect for the shadow-map half of
            // this). Mobile's own lower ceiling always wins over the fullscreen bump — a phone in
            // fullscreen still has a phone GPU.
            // The mobile ceiling is also what bounds roof rib legibility on long buildings, and
            // that was measured rather than assumed. Roof ribs are real swept geometry at a
            // constant 0.2 m pitch (envelopePanelGeometry.ts), so a 50 m building carries ~250 of
            // them; the camera frames it into ~200 CSS px of preview, which is well under one
            // rib per pixel, and the far slope reads as a moire speckle rather than as profiled
            // sheet. It is NOT the procedural noise maps: removing `normalMap` from every
            // material outright moves the frame by at most 2/255, so anisotropy and repeat are
            // the wrong lever. Raising this ceiling is the right one, and it works — probed at
            // 390px with a 50 m building, 2 visibly evens the dashes and 3 resolves them into
            // clean continuous ribs — but 3 is 4x the fragments of 1.5 on the device least able
            // to afford them, and no phone-hardware frame timing has been taken to justify that
            // trade. Left at 1.5 deliberately: a cosmetic gain at long lengths does not outrank a
            // deliberate perf tier, and the fix is recorded here so it can be taken as a decision
            // with device testing rather than discovered again from the symptom.
            maxDpr={previewMaxDpr(isMobile, isFullscreen)}
            shadowMapSize={isFullscreen ? 2048 : 1024}
            // /angary's sheet: a colour per part and per system — the light lid, cooler steel walls, warm white sandwich
            // panels (10.10, materials.ts)
            wallColor={onSheet ? SHEET_WALL_COLOR : wallPresetColor(wallPreset)}
            roofColor={onSheet ? SHEET_ROOF_COLOR : roofPresetColor(roofPreset)}
            wallSandwichColor={onSheet ? SHEET_WALL_SANDWICH_COLOR : undefined}
            roofSandwichColor={onSheet ? SHEET_ROOF_SANDWICH_COLOR : undefined}
            showScaleFigure={showScaleFigure}
            bottomInsetPx={overlayInsetPx}
            topInsetPx={inPageSheet ? toolsInsetPx : 0}
          />
        </Suspense>
      </ThreeErrorBoundary>
      {/* Plain HTML, not WebGL text (brief §27) — renders immediately, independent of the
          lazy three.js chunk, so the numbers are there even while "Завантаження 3D…" is
          still showing. Outside ThreeErrorBoundary on purpose: a renderer failure should
          still leave this orientation readout on screen right up until the fallback to
          Technical actually happens. */}
      <ThreeDimensionOverlay
        // on /angary's sheet, which has no toggle for them, the sizes hidden in the expanded view come back (10.10, QA);
        // the research screen keeps the visitor's choice across visits
        key={inPageSheet ? 'sheet' : 'view'}
        onBottomInsetChange={onOverlayInset}
        widthM={widthM}
        lengthM={lengthM}
        eaveM={eaveHeightM}
        ridgeM={ridgeM}
      />
      {/* nothing in the request: the 3D has nothing to build — said, rather than an empty field with a shadow (10.10, QA) */}
      {!domain.scope.foundation && !domain.scope.frame && !domain.scope.walls && !domain.scope.roof && (
        <p className="hc-three-empty">Нічого не обрано в{'\u00A0'}обсязі робіт</p>
      )}
      {/* Travels with the same Canvas into fullscreen, where the rest of the page is inert.
          Remains available even when the visitor hides the visual dimension overlay. */}
      <p id={descriptionId} className="hc-visually-hidden">
        {previewDescription('three', domain.dimensions, ridgeM)}
      </p>
    </div>
  );
}
