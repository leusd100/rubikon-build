'use client';

import { useCallback, useId, useMemo, useRef, useState } from 'react';
import type { HangarDomainModel } from '../../lib/configurator/domainModel';
import type { HangarPresentationDemo } from '../../lib/configurator/presentationDemo';
import { buildThreeScene } from '../../lib/configurator/threeSceneModel';
import { ConfiguratorFrameView } from './ConfiguratorFrameView';
import { HangarGeneralView } from './HangarGeneralView';
import { HangarPreview } from './HangarPreview';
import { HangarThreeCanvas } from './HangarThreeCanvas';
import { PreviewSheetSurface, type PreviewSheet } from './PreviewSheetSurface';
import { useHangarPreviewMode, type PreviewMode } from './useHangarPreviewMode';
import { useFirstViewBuildUp } from './useFirstViewBuildUp';
import { FullscreenPreviewFrame } from './three/FullscreenPreviewFrame';
import { MaterialPresetPicker } from './three/MaterialPresetPicker';
import {
  DEFAULT_ROOF_PRESET,
  DEFAULT_WALL_PRESET,
  type RoofPresetId,
  type WallPresetId,
} from './three/materialPresets';
import { useConfiguratorMobile } from './three/useConfiguratorMobile';

export type { PreviewSheet } from './PreviewSheetSurface';

// The drawing and the optional 3D view share one configuration. Fullscreen, presets and
// the scale figure are presentation state only and never feed the summary or the inquiry.

function ModeSwitch({
  mode,
  onSelect,
  threeAvailable,
}: Readonly<{
  mode: PreviewMode;
  onSelect: (mode: 'technical' | 'three') => void;
  threeAvailable: boolean;
}>) {
  return (
    // A group of two toggle buttons rather than tabs: tabs imply different content, and these are
    // two renderings of the same object. `aria-pressed` gives assistive tech the state without a
    // custom roving-tabindex implementation to get wrong.
    <fieldset className="hc-mode-switch" aria-label="Вид візуалізації">
      <button
        type="button"
        aria-pressed={mode === 'technical'}
        className={mode === 'technical' ? 'is-active' : undefined}
        onClick={() => onSelect('technical')}
      >
        Технічний вид
      </button>
      <button
        type="button"
        aria-pressed={mode === 'three'}
        className={mode === 'three' ? 'is-active' : undefined}
        onClick={() => onSelect('three')}
        disabled={!threeAvailable}
        title={threeAvailable ? undefined : 'Ваш браузер не підтримує 3D-перегляд'}
      >
        3D
      </button>
    </fieldset>
  );
}

function DemoStatusStrip({
  demo,
  onReturn,
}: Readonly<{
  demo: HangarPresentationDemo;
  onReturn: () => void;
}>) {
  return (
    <div className="hc-preview-demo-status">
      <span>{demo.label} · ваш вибір не змінено</span>
      <button type="button" onClick={onReturn}>Повернути мій варіант</button>
    </div>
  );
}

/** The two drawn views: the frame on «Каркас», else the general view on /angary's sheet, the technical view elsewhere */
function DrawnView({
  mode,
  onSheet,
  domain,
  released,
  tools,
  hint3d = false,
  onCaption,
}: Readonly<{
  mode: PreviewMode;
  onSheet: boolean;
  domain: HangarDomainModel;
  released: number;
  tools: boolean;
  /** The first view has played through and the 3D chip is on the picture: the sheet points at it once (19.11) */
  hint3d?: boolean;
  onCaption: (caption: string) => void;
}>) {
  if (mode === 'frame' && onSheet) return <ConfiguratorFrameView onCaption={onCaption} />;
  // /angary's sheet draws the general view in the frame drawing's language (10.10, HangarGeneralView); the research
  // screen keeps the old technical view
  if (onSheet) return <HangarGeneralView domain={domain} released={released} tools={tools} hint3d={hint3d} />;
  return <HangarPreview domain={domain} released={released} />;
}

export function HangarPreviewModes({
  domain,
  presentationDemo,
  presentationAnnouncement,
  onEndPresentationDemo,
  sheet,
  frame = false,
}: Readonly<{
  domain: HangarDomainModel;
  /** The configurator's «Каркас» step is open (07.10): the sheet shows the frame (ConfiguratorFrameView) */
  frame?: boolean;
  presentationDemo?: HangarPresentationDemo | null;
  presentationAnnouncement?: string;
  onEndPresentationDemo?: () => void;
  /** /angary lays the preview on a drawing sheet: rulers, a title block with what is shown, the object and the view
   *  switch, a dark image field in both themes (configurator-sheet.css). /configurator-preview keeps its card. */
  sheet?: PreviewSheet;
}>) {
  const onSheet = Boolean(sheet);
  const drawingRef = useRef<HTMLDivElement>(null);
  const {
    effectiveMode, showThree, threeAvailable, selectMode, handleThreeError,
    isFullscreen, enterFullscreen, exitFullscreen, threeChip, toggleThreeChip, toolsInsetPx, viewNote,
  } = useHangarPreviewMode(onSheet, frame, drawingRef);
  const descriptionId = useId();
  const isMobile = useConfiguratorMobile();

  // /angary's 3D is light steel on the dark sheet, with no colour choice (07.10): the default graphite read as grey on
  // grey there. The research screen keeps its presets.
  const [wallPreset, setWallPreset] = useState<WallPresetId>(sheet ? 'light-grey' : DEFAULT_WALL_PRESET);
  const [roofPreset, setRoofPreset] = useState<RoofPresetId>(sheet ? 'light-grey' : DEFAULT_ROOF_PRESET);
  // «Що показано» in the «Каркас» view: the step or the node on show (ConfiguratorFrameView)
  const [frameCaption, setFrameCaption] = useState('Каркас · попередня схема');
  const [showScaleFigure, setShowScaleFigure] = useState(false);
  // How much of the canvas's bottom edge the dimension readout covers, measured by the overlay
  // itself. Lives here because the camera needs it and the overlay draws it, and they are siblings.
  const [overlayInsetPx, setOverlayInsetPx] = useState(0);
  const modeSwitchAnchorRef = useRef<HTMLDivElement>(null);
  const { released, playedThrough } = useFirstViewBuildUp(drawingRef, onSheet, sheet?.untouched ?? false);

  // Built here, from the same DomainModel the technical view consumes, so both representations
  // are guaranteed to describe the same configuration. Memoised so a mode switch alone never
  // rebuilds geometry.
  const threeScene = useMemo(() => buildThreeScene(domain), [domain]);

  const handleEndPresentationDemo = useCallback(() => {
    onEndPresentationDemo?.();
    if (!isFullscreen) {
      const anchor = modeSwitchAnchorRef.current;
      requestAnimationFrame(() => anchor?.querySelector<HTMLButtonElement>('button')?.focus());
    }
  }, [isFullscreen, onEndPresentationDemo]);

  const demoStrip = presentationDemo
    ? <DemoStatusStrip demo={presentationDemo} onReturn={handleEndPresentationDemo} />
    : null;

  const view = showThree ? (
    <FullscreenPreviewFrame
      active={isFullscreen}
      onExit={exitFullscreen}
      className={sheet ? 'hc-fullscreen-sheet' : undefined}
      labelledBy="Розгорнутий перегляд 3D-моделі ангара"
      describedBy={descriptionId}
      announcement={presentationAnnouncement}
      status={demoStrip}
    >
      <HangarThreeCanvas
        domain={domain}
        scene={threeScene}
        onSheet={onSheet}
        isMobile={isMobile}
        isFullscreen={isFullscreen}
        wallPreset={wallPreset}
        roofPreset={roofPreset}
        showScaleFigure={showScaleFigure}
        overlayInsetPx={overlayInsetPx}
        toolsInsetPx={toolsInsetPx}
        descriptionId={descriptionId}
        onError={handleThreeError}
        onOverlayInset={setOverlayInsetPx}
      />
    </FullscreenPreviewFrame>
  ) : (
    <DrawnView mode={effectiveMode} onSheet={onSheet} domain={domain} released={released} tools={threeAvailable} hint3d={playedThrough && threeAvailable} onCaption={setFrameCaption} />
  );

  // Fullscreen and secondary 3D actions — brief §10's own suggested hierarchy: mode switch stays
  // primary, everything else stays a small, clearly secondary action beside it. Only meaningful in
  // 3D, so only shown there — no dead controls in Technical mode.
  const expand = (
    <button type="button" className={sheet ? 'hc-sheet-expand' : 'hc-secondary-action'} onClick={enterFullscreen}>
      Розгорнути
    </button>
  );

  // Colours and the scale figure: under the picture on the research screen only — /angary's 3D has none (07.10)
  const threeOptions = (
    <>
      <MaterialPresetPicker
        wallPreset={wallPreset}
        roofPreset={roofPreset}
        onWallPresetChange={setWallPreset}
        onRoofPresetChange={setRoofPreset}
        wallsInScope={domain.scope.walls}
        roofInScope={domain.scope.roof}
      />
      <label className="hc-scale-figure-toggle">
        <input
          type="checkbox"
          checked={showScaleFigure}
          onChange={(e) => setShowScaleFigure(e.target.checked)}
        />
        <span>Показати людину для масштабу</span>
      </label>
    </>
  );

  return (
    <>
      {!isFullscreen && (
        <output className="hc-visually-hidden hc-presentation-announcement" aria-live="polite" aria-atomic="true">
          {presentationAnnouncement || viewNote}
        </output>
      )}
      {!isFullscreen && demoStrip}
      {sheet ? (
        <PreviewSheetSurface
          sheet={sheet}
          mode={effectiveMode}
          frameCaption={frameCaption}
          imageRef={drawingRef}
          domain={domain}
          threeChip={threeChip}
          onThreeChip={toggleThreeChip}
          expand={expand}
        >
          {view}
        </PreviewSheetSurface>
      ) : (
        <>
          <div className="hc-preview-toolbar">
            <div className="hc-preview-toolbar-actions">
              {showThree && <div className="hc-preview-secondary-actions">{expand}</div>}
              <div ref={modeSwitchAnchorRef}>
                <ModeSwitch mode={effectiveMode} onSelect={selectMode} threeAvailable={threeAvailable} />
              </div>
            </div>
          </div>
          <div className="hc-preview-surface">{view}</div>
        </>
      )}

      {/* Material presets + scale figure toggle — secondary, below the preview rather than
          crowding the toolbar (brief §10: "not a cockpit"). Only relevant in 3D (colour and a 3D
          scale prop mean nothing on the technical line drawing), and hidden entirely while
          fullscreen — the expanded view is deliberately minimal chrome (canvas + overlay + close
          only), matching FullscreenPreviewFrame's own doc comment. */}
      {showThree && !isFullscreen && !sheet && (
        <div className="hc-preview-secondary-panel">{threeOptions}</div>
      )}
    </>
  );
}
