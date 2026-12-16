import { useCallback, useEffect, useState, type RefObject } from 'react';
import { PREVIEW_LABELS } from './sheetLabels';
import { useWebglSupport } from './three/useWebglSupport';

export type PreviewMode = 'technical' | 'frame' | 'three';

export function useHangarPreviewMode(onSheet: boolean, frame: boolean, drawingRef: RefObject<HTMLDivElement | null>) {
  const showFrame = frame && onSheet;
  const [requestedMode, setRequestedMode] = useState<'technical' | 'three'>('technical');
  // Switching to the frame permanently closes 3D. Otherwise returning from that step
  // would create a new WebGL context without the visitor asking for one.
  if (showFrame && requestedMode === 'three') setRequestedMode('technical');

  const [threeFailed, setThreeFailed] = useState(false);
  const webgl = useWebglSupport();
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [toolsInsetPx, setToolsInsetPx] = useState(0);
  const threeAvailable = webgl === 'available' && !threeFailed;

  const handleThreeError = useCallback(() => {
    setThreeFailed(true);
    setRequestedMode('technical');
    setIsFullscreen(false);
  }, []);

  const showThree = requestedMode === 'three' && threeAvailable && !showFrame;
  const drawing = showFrame ? 'frame' : 'technical';
  const effectiveMode: PreviewMode = showThree ? 'three' : drawing;
  const exitFullscreen = useCallback(() => setIsFullscreen(false), []);

  // What the sheet's one 3D button just showed, for the hidden status line (09.10, audit F76): the button keeps focus
  // as its words change, and a screen reader hears the new «Що показано»
  const [viewNote, setViewNote] = useState('');
  /** As 3D opens on the sheet: how far down the picture its chips reach, for the model to stand clear under them. (The
   *  drawing's legend is under the 3D too since 10.10, so the sheet keeps its height both ways without measuring it —
   *  a phone's picture took the legend's height, --hc-legend-h, and on a tablet it jumped 102 px.) */
  const holdField = (chip: HTMLElement) => {
    const tools = chip.closest<HTMLElement>('.hc-sheet-tools');
    if (!tools) return;
    setToolsInsetPx(tools.offsetTop + tools.offsetHeight + 8);
  };
  const toggleThreeChip = (chip: HTMLElement) => {
    if (!showThree) holdField(chip);
    const next = showThree ? 'technical' : 'three';
    setRequestedMode(next);
    setViewNote(PREVIEW_LABELS[next]);
  };
  // 3D goes when the phone's mini drawing comes (10.10, audit F55): the mini drawing has no chip to go back by, and held
  // the 3D picture under the header with no way to the drawing
  useEffect(() => {
    const layout = drawingRef.current?.closest<HTMLElement>('.hc-layout');
    if (!onSheet || !showThree || isFullscreen || !layout) return undefined;
    const observer = new MutationObserver(() => {
      if ('configuring' in layout.dataset) setRequestedMode('technical');
    });
    observer.observe(layout, { attributes: true, attributeFilter: ['data-configuring'] });
    return () => observer.disconnect();
  }, [onSheet, showThree, isFullscreen, drawingRef]);

  return {
    effectiveMode, showThree, threeAvailable, selectMode: setRequestedMode, handleThreeError,
    isFullscreen, enterFullscreen: () => setIsFullscreen(true), exitFullscreen,
    threeChip: threeAvailable && !showFrame, toggleThreeChip, toolsInsetPx, viewNote,
  };
}
