'use client';

import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type KeyboardEvent } from 'react';
import { queueProofEvent } from '../../lib/proofAnalytics';
import { serhiiName } from '../../data/people';
import type { HomeProofCase } from '../../data/homeProof';
import { DrawingSheet } from '../DrawingSheet';
import { ProofFrame, ProofHover, ProofMarks, ProofLabels, ProofPoint } from './ProofFrame';
import { useFirstSweep } from './proof-contour/useFirstSweep';
import { useLabelFit, useRoom } from './proof-contour/useLabelFit';
import { useNodeDetail } from './proof-contour/useNodeDetail';
import { useNodeHint } from './proof-contour/useNodeHint';
import { bringIntoView, FOCUS_SPLIT, FOCUS_SPLIT_PHONE, useScopeFocus } from './proof-contour/useScopeFocus';
import { clamp, DEFAULT_SPLIT, phoneNow, useSeam } from './proof-contour/useSeam';
import { TOUR, useTour } from './proof-contour/useTour';
import { Arrow } from '../Arrow';
import { type DetailId, PROOF_DETAILS } from './ProofDetails';
import { LAYERS, type Layer, dataFlag, litStep, stampFit, valueText } from './proof-contour/layers';
import { DetailDialog } from './proof-contour/DetailDialog';
import { cameraIn, useSchemePointer } from './proof-contour/useSchemePointer';
import { ContourLines, ContourPhoto, ContourTrace, HeldLine } from './proof-contour/ContourArtwork';
import { NodeButtons, NodePins } from './proof-contour/ContourNodes';
import { LayerControls } from './proof-contour/LayerControls';

// HOME's proof (owner, 04.10): ONE «Креслення» sheet with the real photo, and right of a seam the visitor moves the same
// frame as a tracing — grey, dark, on a fine grid — with one of three layers over it, chosen in the title block:
//   «Каркас» (the default) — a SCHEME of a frame of the type the owner names for this object, drawn inside the
//     silhouette measured from eight photos of this hangar, in the photo's own perspective (app/data/homeProofFrame.ts,
//     app/data/homeProofContour.ts): illustrative, labelled so on the sheet («Схема · без розмірів») and in the note;
//     with the walls and the central row of columns the owner remembers, but never this building's drawn structure —
//     nobody can see it under the cladding and its drawings were not kept. The outline is one solid copper line, and the
//     scheme carries no figure (owner, 09.10: the roof's slope, the last one, is gone too);
//   «Сніг» — the same scheme with the snow's way through it, link by link, roof to ground; «Вітер» — the wind's, across
//     the building, in its own cool tint (owner review, 04.10).
// («Контур», the measured lines with their measured / approximate split and three figures, is gone — owner, 05.10:
// «клієнту точно цього не треба знати».)
// The scheme never goes over the photo: it lives right of the seam only, and so do the words that belong to it — the
// stamp that says what it is and the load's chain, clipped at the seam (owner, 05.10: «Контур на фото», which laid the
// measured lines over the photo too, is gone).
//
// The seam is a real range input (keys, screen readers). Mouse and pen drag anywhere in the frame; a finger drags only
// the handle, so the page still scrolls and zooms under a thumb, and on a phone «Фото» / «Схема» show one side whole.
// The seam moves only while a button is held or a finger is on the handle (owner, 05.10: a mouse leading it on its own
// is gone). Passing a line of the outline — a gate's jamb, a corner of the gable — the seam lights it up over the photo
// and names it at its top, but never holds there (owner, 04.10: a magnet at the gates «не дуже»); keys and screen
// readers step as before.
// Arriving with motion (owner review, 04.10 — «шов-плотер»; owner 06.11 — «Спершу рентген»), the sheet plots in as the
// X-ray of the whole building, then the seam passes once, slowly, from the left edge to its rest (Phase 5: one move, no
// turn and no rings), and what it has passed is the real photo, whole; the figures and names come in together when it
// rests. A mouse or pen pressed in the sheet, a finger on the handle or a button, or a key there stops that; scrolling
// the page over the sheet does not (review, 04.10: a wheel or a swipe is how a visitor arrives). With reduced motion or
// without JavaScript the sheet stands complete at its resting split, the controls disabled until the page is hydrated.
//
// On a laptop the sheet fits under the header: the stage keeps the sheet's width and crops the photo's sky and gravel
// (home-v2.css); the photo, its tracing and every layer share one canvas in the photo's own pixels, so nothing slides.

// The parts that keep their own state and timing live in ./proof-contour: the seam and its drag (useSeam), the first
// view's sweep (useFirstSweep), the room the words have against the seam (useLabelFit), a scope's cell lighting its part
// (useScopeFocus), the node open (useNodeDetail) and the tour (useTour). Their effects run in this order, as when they
// were written here.

const PAGE_STEP = 10;
/** «Як це будується» (owner, 05.10): the scheme assembled in the order it is built, a step every BUILD_STEP ms
 *  (home-v2.css, data-building), its step named in the corner; the names come back once the last step lands */
const BUILD_STEP = 700;
const BUILD_STEPS = ['Фундаменти', 'Стіни з газобетону', 'Колони', 'Ферми лягають на опори', 'Прогони й в’язі'] as const;
const BUILD_MS = BUILD_STEP * (BUILD_STEPS.length + 1);
/** Where the brief for a hangar like this one starts */
const BRIEF_HREF = '/angary#configurator';

/** `run` once the visitor's press or key now under way has ended (its pointerup, click or keyup), or a moment after.
 *  Returns its cancel (the sheet unmounted meanwhile) */
function afterInput(run: () => void) {
  const kinds = ['pointerup', 'pointercancel', 'click', 'keyup'] as const;
  let done = false;
  let soon: number | undefined;
  const cancel = () => {
    done = true;
    for (const kind of kinds) window.removeEventListener(kind, later, true);
    window.clearTimeout(timer);
    window.clearTimeout(soon);
  };
  const once = () => {
    if (done) return;
    cancel();
    run();
  };
  const later = () => { soon = window.setTimeout(once, 0); };
  for (const kind of kinds) window.addEventListener(kind, later, true);
  const timer = window.setTimeout(once, 900);
  return cancel;
}

/** The keys that move a range's value */
const RANGE_KEYS = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End']);

// False in the server markup and the hydrating render, true after (ProjectInquiryForm's idiom)
const subscribeToNothing = () => () => undefined;

/** How long a smooth scroll to the frame takes before the assembly starts */
const SCROLL_FIRST = 450;
/** DEC-42 (a), the owner's choice of 13.10 (Phase 5): after the arrival this node is lit — its letter and its ring on the
 *  scheme, its pill — and one line says what a press does; nothing opens by itself. Until 13.10 it opened over the photo
 *  on a laptop or a tablet (owner, 09.10: so nobody passes the block without seeing that the scheme opens), covering
 *  35–60 % of the photo's half (1440 × 900, 1250 × 613); a phone's letter В called instead. The line stood over the photo's
 *  corner until 07.11 (owner: «Давай також реалізуємо ідеї»): now it is a button beside the ring (useNodeHint), and on a
 *  phone, where the ring rests on the photo's side, a strip under the frame */
const NODE_HINT: DetailId = 'ridge';
/** The letters А, Б, В ring a few times once the sweep or the assembly has put them up, so the nodes behind them are
 *  found (owner, 05.10: found by chance) */
const NODES_HINT_MS = 2800;

function hintNodes(stage: HTMLElement, after: number) {
  window.setTimeout(() => {
    stage.dataset.nodesHint = '';
    window.setTimeout(() => delete stage.dataset.nodesHint, NODES_HINT_MS);
  }, after);
}

export function ProofContour({ photo }: Readonly<{ photo: HomeProofCase['photo'] }>) {
  const [chosen, setChosen] = useState<Layer | null>(null);
  const [loadRun, setLoadRun] = useState(0);
  const [windRun, setWindRun] = useState(0);
  const ready = useSyncExternalStore(subscribeToNothing, () => true, () => false);
  // The title block's node pointed at or focused: its letter and its ring light on the scheme, before the press
  const [peekNode, setPeekNode] = useState<DetailId | null>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const rangeRef = useRef<HTMLInputElement>(null);
  // The canvas on the right side the pointer is read against
  const paneCanvasRef = useRef<HTMLDivElement>(null);
  // «Як це будується»: replayed on every press (a new key restarts it), and whether it runs now
  const [buildRun, setBuildRun] = useState(0);
  const [building, setBuilding] = useState(false);
  const buildTimer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(buildTimer.current), []);

  // Loops (a load's streams, its drops) stop while the frame is off the screen (audit 08.10, F15: 19 infinite animations
  // ran to the end of the visit, 6 % of a laptop's main thread, ~20 % of a slow phone's)
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    // The newest entry: one call can hold several (DrawingSheet), and the first of them may be a stale «out of view»
    const seen = new IntersectionObserver((entries) => {
      if (entries.at(-1)!.isIntersecting) delete stage.dataset.offscreen;
      else stage.dataset.offscreen = '';
    });
    seen.observe(stage);
    return () => seen.disconnect();
  }, []);

  const layer: Layer = chosen ?? 'frame';
  const rightSide = LAYERS[layer];

  const seam = useSeam(stageRef);
  const { split, setSplit, dragging, snap, snapWords, liveRef, paneRef, innerRef, railRef, handleRef, endDrag, clearLit } = seam;
  // node Г's hint (NODE_HINT): due once the arrival rests, over at the visitor's first own move in the sheet — and over for
  // good then (a phone's strip under the frame keeps its room until that move, so its line comes in without moving the page)
  const [nodeHint, setNodeHint] = useState(false);
  const [hintOver, setHintOver] = useState(false);
  const closingStrip = useRef(false);
  const stripWait = useRef<(() => void) | null>(null);
  useEffect(() => () => stripWait.current?.(), []);
  const toggleHint = (on: boolean) => {
    setNodeHint(on);
    if (on || closingStrip.current) return;
    closingStrip.current = true;
    // …once the press or the key that ended it is over: closed on its pointerdown, the strip moved the title block 44 px
    // under a finger still on a pill, and the tap's click landed on another one (07.11)
    stripWait.current = afterInput(() => setHintOver(true));
  };
  const endHint = () => toggleHint(false);
  const hintRef = useRef<HTMLSpanElement>(null);
  useFirstSweep(stageRef, { paneRef, innerRef, railRef, handleRef }, toggleHint);
  const room = useRoom(stageRef, layer);
  // Each time the camera is back at rest: the words and letters cut against the seam are read again then (useLabelFit
  // reads none while the scheme's canvas is moved)
  const [cameraRests, setCameraRests] = useState(0);
  const node = useNodeDetail(stageRef, rangeRef, { liveRef, handleRef, setSplit, canvasRef: paneCanvasRef, onCameraRest: () => setCameraRests((count) => count + 1) });
  const {
    detail, dropDetail, detailSheet, cardShown, flowOn, setFlowOn, nodeOnPhoto, detailPinsRef,
    leaderRef, leaderDotRef, touringRef, showNode, closeDetail, closeKeepingFocus,
  } = node;

  // A node from the scheme itself — its letter, or its ring (audit 08.10, F06: a click on the ring moved the seam and hid
  // the node instead of opening it)
  const pressNode = (id: DetailId) => {
    // (a finger's tap on a ring is no press on a button: the hint goes here)
    endHint();
    if (detail !== id && !phoneNow() && stageRef.current) bringIntoView(stageRef.current);
    showNode(id);
    if (detail !== id) queueProofEvent('node_open', id);
  };

  const {
    point, pointed, pointAt, dropPoint, setPoint, hit, tipRef, dropHit, pointerFocus, setPointerFocus,
    onPointerDown, onPointerMove, onPointerLeave, onPointerUp,
  } = useSchemePointer({ stageRef, rangeRef, paneCanvasRef, seam, node, ready, layer, pressNode });

  // The load's chain in the legend, word by word: a word pointed at or pressed lights its link on the scheme alone
  const [stepOn, setStepOn] = useState<number | null>(null);
  const [stepPeek, setStepPeek] = useState<number | null>(null);
  const toggleStep = (n: number) => setStepOn((on) => (on === n ? null : n));
  // A scope's cell lighting its part: nothing else lit meanwhile — no held line, no weight on the roof, no node open
  const focusPart = useScopeFocus(stageRef, {
    liveRef,
    setSplit,
    onFocus: () => {
      clearLit();
      setPoint(null);
      dropDetail();
    },
  });

  // On a laptop the picture takes the height the window has left (home-v2.css): the sheet's other parts — the rulers, the
  // title block, however many lines its note wraps to — are measured here, so the title block is never pushed under the
  // picture (owner, 04.10: on a short window the picture covered the note)
  useEffect(() => {
    const image = stageRef.current?.parentElement;
    const sheet = image?.closest<HTMLElement>('figure');
    if (!image || !sheet) return;
    const measure = () => {
      sheet.style.setProperty('--hv2-sheet-rest', `${Math.ceil(sheet.offsetHeight - image.offsetHeight)}px`);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(sheet);
    const caption = sheet.querySelector('figcaption');
    if (caption) observer.observe(caption);
    return () => observer.disconnect();
  }, []);

  const { stampShort, stampNone, narrowLeft, narrowRight, tagYield, snapPlace, snapLabelRef } = useLabelFit(stageRef, { room, split, layer, snap, cameraRests });

  // The range moved while the camera holds the seam at its place (a Shift+Tab from the node's card reaches it): the node is
  // put away first, as a press in the frame does, and that key or input is swallowed — the seam the visitor sees (34 %)
  // is not where the range stands (their own split), so a step from the range's value would jump it, unseen till the
  // close (review 07.11: ArrowRight ×6 read 68 with the seam drawn at 34). The focus stays on the range; the next key
  // moves the seam from where it is now seen. True: swallowed
  const rangeBesideNode = () => {
    const stage = stageRef.current;
    if (!stage || !cameraIn(stage)) return false;
    closeKeepingFocus();
    return true;
  };
  // Arrows step by one through the native range; the larger steps are the same in every browser
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    setPointerFocus(false);
    clearLit();
    if (RANGE_KEYS.has(event.key) && rangeBesideNode()) {
      event.preventDefault();
      return;
    }
    const to = { PageUp: Math.round(split) + PAGE_STEP, PageDown: Math.round(split) - PAGE_STEP, Home: 0, End: 100 }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    setSplit(clamp(to));
  };

  // A layer chosen with the seam far right brings the right side back into view; the load is replayed on every press,
  // and on a phone its way down the frame wants the wider right side
  const choose = (next: Layer) => {
    setStepOn(null);
    setStepPeek(null);
    dropHit();
    clearLit();
    dropPoint();
    if (next !== 'frame') dropDetail();
    setChosen(next);
    if (next === 'load' || next === 'wind') {
      (next === 'load' ? setLoadRun : setWindRun)((run) => run + 1);
      const phone = window.matchMedia('(max-width: 760px)').matches;
      if (phone && split > 40) setSplit(40);
      else if (split >= 85) setSplit(DEFAULT_SPLIT);
    } else if (split >= 85) {
      setSplit(DEFAULT_SPLIT);
    }
  };

  // «Як це будується»: the scheme on, the seam glided left so the gable shows whole, then the assembly
  const build = () => {
    clearLit();
    dropPoint();
    dropDetail();
    setChosen('frame');
    const to = phoneNow() ? FOCUS_SPLIT_PHONE : FOCUS_SPLIT;
    if (liveRef.current > to) setSplit(to);
    const wait = stageRef.current && bringIntoView(stageRef.current) ? SCROLL_FIRST : 0;
    setBuilding(false);
    window.clearTimeout(buildTimer.current);
    buildTimer.current = window.setTimeout(() => {
      setBuildRun((run) => run + 1);
      setBuilding(true);
      buildTimer.current = window.setTimeout(() => {
        setBuilding(false);
        if (stageRef.current) hintNodes(stageRef.current, 0);
      }, BUILD_MS);
    }, wait);
  };

  const { tourStep, calling, toggleTour } = useTour(stageRef, {
    touringRef, flowOn, setFlowOn, setSplit, showNode, closeDetail, build, choose, pointAt,
  });

  // A node from the title block: the scheme on, its ring in view, the frame on the screen (a phone's sheet covers it)
  const openNode = (id: DetailId) => {
    clearLit();
    dropPoint();
    endHint();
    setChosen('frame');
    if (!phoneNow() && stageRef.current) bringIntoView(stageRef.current);
    showNode(id);
    if (detail !== id) queueProofEvent('node_open', id);
  };

  // A quiet way out for another task than a hangar (audit 08.10: the brief leads to hangars only): under the line on a
  // laptop (the action cell's height is the title block's, and the sheet must fit the window), under the brief on a phone
  // (the thumb is there). One shows at a time (home-v2.css, data-place)
  const exitLink = (place: 'line' | 'action') => (
    <a className="link-arrow hv2-contour-exit" data-place={place} href="#inquiry" onClick={() => queueProofEvent('exit_click')}>
      Інша задача? Розкажіть коротко <Arrow to="down" />
    </a>
  );
  // Once the visitor has watched a load go down or the frame go up, the way on to their own hangar lights up
  const engaged = loadRun + windRun + buildRun > 0;
  // Node Г's hint shows on «Каркас» at rest only: not over a node open, the tour or a scope's cell lighting its part
  const hinting = nodeHint && ready && layer === 'frame' && !detail && tourStep === null && focusPart === null;
  const hintItem = PROOF_DETAILS.find((entry) => entry.id === NODE_HINT)!;
  useNodeHint(stageRef, hintRef, { on: hinting, id: NODE_HINT, split });
  // The hint's words, the press's own («Натисніть» to a pointer, «Торкніться» to a finger), in two parts so a narrow room
  // can take them in two lines
  const hintWords = (verb: string) => (
    <>
      <span>{verb} {hintItem.letter} —</span> <span data-part="2">покажемо вузол зблизька</span>
    </>
  );
  const hintButton = (className: string) => (
    // (disabled only until hydration: the press that ends the hint would disable it before its own click; hidden, it takes
    // no press)
    <button type="button" className={className} disabled={!ready} tabIndex={hinting ? undefined : -1} onClick={() => openNode(NODE_HINT)}>
      <i className="hv2-contour-node-letter" aria-hidden="true">{hintItem.letter}</i>
      <span data-input="hover">{hintWords('Натисніть')}</span>
      <span data-input="touch">{hintWords('Торкніться')}</span>
    </button>
  );
  const nodeButtons = (place: 'stage' | 'block') => (
    <NodeButtons place={place} detail={detail} ready={ready} onOpen={openNode} onPeek={setPeekNode} hinted={hinting ? NODE_HINT : null} />
  );

  const sliderLabel = 'Порівняти фото й схему';

  return (
    <DrawingSheet
      className="hv2-contour"
      imageClassName="hv2-contour-media"
      cells={[
        { label: 'Ліворуч', value: 'Фото об’єкта' },
        {
          tone: 'note',
          label: 'Об’єкт',
          // One line that says what this is (audit 08.10: three kickers and a four-sentence note, all under 14 px). The
          // provenance — before RUBIKON BUILD, the foreground retouched — stays under the sheet (EngineeringSignature)
          value: (
            <>
              <span className="hv2-contour-line">{`Реальний ангар, який вів ${serhiiName}, і схема каркаса такого типу, без розмірів.`}</span>
              {exitLink('line')}
            </>
          ),
        },
        {
          label: 'Праворуч',
          className: 'hv2-contour-right',
          value: (
            <LayerControls
              layer={layer} ready={ready} choose={choose} loadRun={loadRun} windRun={windRun}
              stepOn={stepOn} toggleStep={toggleStep} setStepPeek={setStepPeek}
            >
              {nodeButtons('block')}
            </LayerControls>
          ),
        },
      ]}
      action={
        <span className="hv2-contour-controls">
          {/* «Тур за 20 секунд» — the frame put up first (owner, 05.10: it took over «Як це будується») — over the way on */}
          <button
            type="button"
            className="hv2-contour-build hv2-contour-tour-btn"
            aria-pressed={tourStep !== null}
            disabled={!ready}
            onClick={toggleTour}
          >
            <i aria-hidden="true" data-stop={dataFlag(tourStep !== null)} />
            {tourStep !== null ? 'Зупинити тур' : 'Тур за 20 секунд'}
          </button>
          {/* The way on: a hangar like this one, the visitor's own (owner, 05.10: in place of «Контур на фото», and
              to be seen) */}
          <a className="hv2-contour-brief" href={BRIEF_HREF} data-lit={dataFlag(engaged)} data-call={dataFlag(calling)} onClick={() => queueProofEvent('brief_click')}>
            <small>Такий ангар, але ваш</small>
            <span>Сформувати бриф <Arrow to="right" /></span>
          </a>
          {exitLink('action')}
        </span>
      }
    >
      <>
        <div
          ref={stageRef}
          className="hv2-contour-stage"
          data-layer={layer}
          data-dragging={dataFlag(dragging)}
          data-pointer-focus={dataFlag(pointerFocus)}
          // The seam's names give way where their side is too narrow, the right one before the stamp; the stamp shortens
          data-narrow-left={dataFlag(narrowLeft)}
          data-narrow-right={dataFlag(narrowRight || tagYield)}
          data-stamp={stampFit(stampNone, stampShort)}
          data-photo-only={dataFlag(split >= 100)}
          data-snapped={dataFlag(snap)}
          data-snap-side={snapPlace.side}
          data-snap-wrap={dataFlag(snapPlace.wrap)}
          data-focus={focusPart ?? undefined}
          data-point={dataFlag(point)}
          data-pointed={dataFlag(pointed)}
          data-detail={detail ?? undefined}
          data-node-hint={hinting ? NODE_HINT : undefined}
          data-hit-node={layer === 'frame' ? hit?.node : undefined}
          data-peek-node={layer === 'frame' && peekNode && !detail ? peekNode : undefined}
          data-step-on={litStep(layer, stepPeek, stepOn)}
          data-building={dataFlag(building)}
          data-touring={dataFlag(tourStep !== null)}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerLeave={onPointerLeave}
          onPointerUp={onPointerUp}
          onPointerCancel={endDrag}
          onLostPointerCapture={endDrag}
        >
          {/* The photo, in one canvas in its own proportion; on a laptop the stage is shorter than the canvas and crops its
              sky and gravel, on a phone it is a close-up of the gable (home-v2.css) */}
          <ContourPhoto photo={photo} detail={nodeOnPhoto ? detail : null} />
          {/* The camera on a node (useNodeCamera): the photo's side dims behind it */}
          <span className="hv2-camera-dim" aria-hidden="true" />
          {/* The right side: a window as wide as the stage, moved to the seam, its content moved back by as much — so the
              tracing and every layer stand still while the window uncovers them, and moving the seam is two transforms the
              compositor does alone, with nothing repainted (review, 05.10: clip-paths repainted the whole drawing on every
              frame of a drag). The same canvas inside, so nothing slides */}
          <div className="hv2-contour-pane" ref={paneRef}>
            <div className="hv2-contour-pane-inner" ref={innerRef}>
              <div className="hv2-contour-canvas" ref={paneCanvasRef}>
                {/* The tracing: the same frame (the same file, so no second download), grey and dark, on a fine grid */}
                <ContourTrace photo={photo} />
                <ProofFrame buildRun={buildRun} loadRun={loadRun} windRun={windRun} wind={layer === 'wind'} ready={ready} />
                <ProofPoint point={layer === 'load' ? point : null} />
                <ProofHover hit={layer === 'frame' ? hit : null} />
                <ContourLines snapped={snap?.line} />
                <ProofMarks />
                <ProofLabels />
                {/* The details' letters on their rings on «Каркас» (homeProofDetailSpots' letter): each opens its node, drawn */}
                <NodePins detail={detail} ready={ready} onOpen={pressNode} detailPinsRef={detailPinsRef} />
              </div>
              {/* …and round the node's ring on the scheme's side, the rest of the scheme dims (still: it is not scaled) */}
              <span className="hv2-camera-veil" aria-hidden="true" />
              {/* The right side's own words, outside the canvas (never cropped): what it is, top right */}
              <span className="hv2-contour-corner" aria-hidden="true">
                <span className="hv2-contour-stamp">
                  <small>
                    Схема
                    {/* a phone keeps the first word only */}
                    <span className="hv2-contour-stamp-more"> · без розмірів</span>
                  </small>
                  <span className="hv2-contour-stamp-text">каркас такого типу, як на цьому об’єкті</span>
                </span>
                {/* «Як це будується»: the step on now */}
                {buildRun > 0 && (
                  <span className="hv2-contour-build-steps" key={buildRun}>
                    {BUILD_STEPS.map((word, index) => (
                      <span key={word} style={{ '--i': index } as CSSProperties}><i>{index + 1}</i>{word}</span>
                    ))}
                  </span>
                )}
              </span>
            </div>
          </div>
          {nodeButtons('stage')}
          {/* Node Г's hint (NODE_HINT): beside its ring on the scheme, a leader to it, the line itself the node's button
              (useNodeHint places it) */}
          <span className="hv2-contour-node-hint" ref={hintRef} data-on={dataFlag(hinting)}>
            <svg className="hv2-contour-node-hint-lead" aria-hidden="true">
              <path />
              <rect width="5" height="5" />
            </svg>
            {hintButton('hv2-contour-node-hint-button')}
          </span>
          {/* «Тур»: the step on, and how far through it */}
          <output className="hv2-contour-tour" data-on={dataFlag(tourStep !== null)}>
            {tourStep !== null && (
              <>
                <i>{tourStep + 1}/{TOUR.length}</i>
                {TOUR[tourStep].name}
                <span className="hv2-contour-tour-bar" key={tourStep} style={{ '--hold': `${TOUR[tourStep].hold}ms` } as CSSProperties} aria-hidden="true" />
              </>
            )}
          </output>
          {/* «Жива схема»: the name by the pointer */}
          <span ref={tipRef} className="hv2-proof-hover-tip" data-on={dataFlag(layer === 'frame' && hit)} aria-hidden="true">
            <b>{hit?.name}</b>
            {hit?.node && <small>Вузол {PROOF_DETAILS.find((entry) => entry.id === hit.node)?.letter} — натисніть літеру</small>}
          </span>
          {/* The held line once more, over both sides: a jamb or a corner the seam passes lies right on the seam, so it
              lights up landing on the photo's edge (review, 04.10) */}
          {snap && <HeldLine id={snap.line} />}
          {/* The node opened (ProofDetails): beside its ring on the scheme's side, the camera on it, a short leader from the
              ring to it (useNodeDetail); «На фото», over the photo's corner, its leader across to the ring */}
          {detail && cardShown && !detailSheet && (
            <svg className="hv2-detail-leader" key={detail} aria-hidden="true">
              <path ref={leaderRef} pathLength={1} />
              <circle ref={leaderDotRef} r="3" />
            </svg>
          )}
          <DetailDialog node={node} />
          <input
            ref={rangeRef}
            className="hv2-contour-range"
            type="range"
            min={0}
            max={100}
            step={1}
            value={Math.round(split)}
            aria-label={sliderLabel}
            aria-valuetext={valueText(Math.round(split), layer)}
            disabled={!ready}
            onChange={(event) => {
              clearLit();
              // (the value React holds stays: the range shows the visitor's split again)
              if (rangeBesideNode()) return;
              setSplit(Number(event.target.value));
            }}
            onKeyDown={onKeyDown}
            onBlur={() => setPointerFocus(false)}
          />
          {/* The seam, its handle, its names and the held line's name ride one full-width rail moved by a transform: moved
              by left, they shifted the page's layout on every frame of the sweep (review, 04.10: CLS) */}
          <span className="hv2-contour-rail" ref={railRef} aria-hidden="true">
            {/* On «Сніг», until the visitor has tried it: the roof takes a weight */}
            <span className="hv2-contour-hint">
              <span data-input="hover">Наведіть на дах — куди піде вага</span>
              <span data-input="touch">Торкніться даху — куди піде вага</span>
            </span>
            <span className="hv2-contour-seamtags">
              <span>‹ Фото</span>
              <span>{rightSide.seam} ›</span>
            </span>
            <span className="hv2-contour-snap" ref={snapLabelRef} aria-hidden="true" style={snapPlace.wrap ? ({ '--snap-max': `${Math.round(snapPlace.max)}px` } as CSSProperties) : undefined}>
              {snapWords?.name}
              <span className="hv2-contour-snap-measure">{snapWords?.name}</span>
            </span>
            <span className="hv2-contour-seam" />
            {/* The handle's clamp off the frame's edges is a transform too, on a rail-wide grip (a transform's per cent is
                its own box's): as left it shifted the layout through the sweep's first 22 px */}
            <span className="hv2-contour-grip">
              <span className="hv2-contour-handle" ref={handleRef}>‹ ›</span>
            </span>
          </span>
        </div>
        {/* A phone: node Г's ring rests on the photo's side there, so its hint is a strip under the frame (07.11), not a
            patch over the photo. Its room is kept from hydration to the visitor's first own move, so the line comes in
            without moving the page; it closes up on that move (home-v2.css) */}
        <span className="hv2-contour-node-strip" data-reserve={dataFlag(ready && !hintOver)} data-on={dataFlag(hinting)}>
          {hintButton('hv2-contour-node-strip-button')}
        </span>
      </>
    </DrawingSheet>
  );
}
