import { useMemo, useState, type ReactNode, type RefObject } from 'react';
import { Arrow } from '../Arrow';
import { DrawingSheet, type SheetCell } from '../DrawingSheet';
import type { HangarDomainModel } from '../../lib/configurator/domainModel';
import { CladdingSection } from './CladdingSection';
import { miniReadout, PREVIEW_LABELS } from './sheetLabels';
import type { PreviewMode } from './useHangarPreviewMode';

/** The title block sets its values in capitals; the metre stays a lower-case «м» (drawing-sheet.css .sheet-unit) */
function SheetValue({ text }: Readonly<{ text: string }>) {
  if (!text.endsWith('\u00A0м')) return text;
  return <>{text.slice(0, -1)}<span className="sheet-unit">м</span></>;
}

/** /angary's preview on a «Креслення» drawing sheet (03.10) — see HangarPreviewModes */
export type PreviewSheet = {
  /** «Об’єкт» in the title block: «Приклад · 24 × 60 × 8 м» or «Ваш ангар · …» (sheetObjectLabel) */
  object: string;
  /** The business configuration is still the default and no demonstration is on: the first view may build itself */
  untouched: boolean;
};

/** The sheet is the surface: the phone's mini drawing holds the whole sheet under the header (HangarConfigurator) */
export function PreviewSheetSurface({
  sheet,
  mode,
  frameCaption,
  imageRef,
  domain,
  threeChip,
  onThreeChip,
  expand,
  children,
}: Readonly<{
  sheet: PreviewSheet;
  mode: PreviewMode;
  frameCaption: string;
  imageRef: RefObject<HTMLDivElement | null>;
  domain: HangarDomainModel;
  /** The chip to the 3D and back is on offer */
  threeChip: boolean;
  onThreeChip: (chip: HTMLElement) => void;
  expand: ReactNode;
  children: ReactNode;
}>) {
  // The phone's mini drawing folds to its sizes' line on request (07.10): over a step's fields it took a third of the
  // screen, more on «Каркас»
  const [folded, setFolded] = useState(false);
  // The steps follow the fold (09.10, audit F21): the page's scroll anchoring held them where they were, so folding left
  // a 120–150 px gap under the mini drawing and showing it again covered the tabs. Off for the frame of the change only:
  // everywhere else anchoring is what keeps the fields still under the finger. On the body, not the root: Chrome keeps
  // anchoring the page with `overflow-anchor: none` on <html>.
  const onToggleFold = () => {
    document.body.style.setProperty('overflow-anchor', 'none');
    window.requestAnimationFrame(() => window.requestAnimationFrame(() => document.body.style.removeProperty('overflow-anchor')));
    setFolded((current) => !current);
  };
  // The phone's mini drawing reads its sizes in the title block, not off the drawing (configurator-sheet.css)
  const readout = useMemo(() => miniReadout(domain), [domain]);
  const showThree = mode === 'three';
  const shownOnSheet = mode === 'frame' ? frameCaption : PREVIEW_LABELS[mode];
  const cells: SheetCell[] = [
    // keyed, and the sizes untranslated: a page translation left them at their old values (08.10)
    {
      tone: 'main',
      label: 'Що показано',
      value: <span key={shownOnSheet}>{shownOnSheet}</span>,
      // the frame's captions differ in length from step to step: a phone keeps two lines for them (sheet css)
      className: mode === 'frame' ? 'hc-sheet-shown is-frame' : 'hc-sheet-shown',
    },
    { label: 'Об’єкт', value: <span translate="no"><SheetValue text={sheet.object} /></span> },
    // shown only by the phone's mini drawing, in place of the other cells
    { value: <span translate="no">{readout}</span>, className: 'hc-sheet-readout' },
  ];

  return (
    <DrawingSheet
      className={`hc-preview-surface hc-preview-sheet${folded ? ' is-folded' : ''}`}
      imageClassName={`hc-preview-image${mode === 'frame' ? ' hc-frame-image' : ''}`}
      imageRef={imageRef}
      cells={cells}
      // shown only by the phone's mini drawing (configurator-sheet.css). Its words are its state, said once (10.10,
      // audit F131): with aria-expanded as well, a screen reader heard «Згорнути, розгорнуто».
      action={(
        <button type="button" className="hc-mini-toggle" onClick={onToggleFold}>
          {/* the picture is «креслення» everywhere (10.10, audit F101: «ескіз» here only); the changing words are its only
              state signal (audit F131) */}
          {folded ? 'Показати креслення' : 'Згорнути'}
        </button>
      )}
    >
      {children}
      {/* The layers the technical drawing cannot show from outside: the insulation, the panel's core (07.10) — in the 3D
          too since 10.10 (QA: on a tablet the legend under the drawing left with the 3D, and the stuck sheet, with
          the step under it, jumped 102 px each way; the 3D's surfaces are the same materials) */}
      {(mode === 'technical' || showThree) && <CladdingSection domain={domain} />}
      {/* 3D, a secondary look: a chip on the drawing opens it, and in 3D the same chip goes back (07.10). One button in
          one place whose words change (09.10, audit F76): two buttons swapped out from under the keyboard, and focus
          fell to the page's start. Not on «Каркас» (09.10, owner, audit F14): the step is the frame's line drawing —
          3D showed the clad hangar and took the step's own list from beside it. «Розгорнути» joins it in 3D, the
          picture's own action. */}
      {threeChip && (
        <div className="hc-sheet-tools">
          <button
            type="button"
            className={showThree ? 'hc-sheet-chip' : 'hc-sheet-chip hc-sheet-three'}
            onClick={(event) => onThreeChip(event.currentTarget)}
          >
            {showThree ? <><Arrow to="left" /> Креслення</> : 'Подивитися в 3D'}
          </button>
          {showThree && expand}
        </div>
      )}
    </DrawingSheet>
  );
}
