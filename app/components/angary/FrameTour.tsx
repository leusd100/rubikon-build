'use client';

import { useMemo, useSyncExternalStore, type CSSProperties, type RefObject } from 'react';
import type { StageSize, TourFocus } from '../useDrawingTour';
import { useHangarInquiryContext } from '../configurator/HangarInquiryContext';
import { deriveDomainModel, sizesProvenance } from '../../lib/configurator/domainModel';
import { deriveSummary } from '../../lib/configurator/deriveSummary';
import { DEFAULT_CONFIGURATOR_STATE, type ConfiguratorState } from '../../lib/configurator/types';
import { TourProgress } from '../directions/TourParts';
import { keepShortWords } from '../../lib/typography';
import { around, type Pt } from './dimetric';
import { LETTER_GAP, ROW_GAP, ROW_GAP_WIDE, VIEW, metres, svgNumber } from './frame-tour/sheet';
import { camera, frameStageTransform, shot } from './frame-tour/camera';
import type { DimLabel } from './frame-tour/dimensions';
import { frameGeometry } from './frame-tour/frameGeometry';
import './frame-tour.css';

// /angary «Каркас вашого ангара — від покрівлі до основи» (UX review 2026-10; redrawn 03.10 — owner: «не завжди
// зрозуміло конструктив», with a load-path reference he liked). The visitor's own frame — span, wall and ridge
// heights, truss or portal frame, the centre row of supports — as a wireframe of its first bays in the drawing-office
// dimetric (the span at 7°, true size; the length at 41°, half size — so the gable keeps its shape): columns,
// trusses or rafters, purlins on the roof, wall purlins on the side and end walls, the end wall’s posts around its gates
// and door (endWallFraming.ts, 04.10), bracing in the braced bays it shows, the coordinate axes with their bubbles, and
// the footings under the ground line — since 10.10 a schematic pad foundation, dashed below the ground, because their
// type is the designer's (the note over the drawing says «умовно»). Its projection and frame members are shared with
// the general view (dimetric.ts), so the two read as one set of drawings.
//
// Five steps, the camera pushing in as on the direction nodes: the span, the frame, purlins and bracing — then two
// loads followed through the structure link by link, each link lighting in copper with its name in the legend above
// the drawing: snow on one frame's strip of roof (roof → purlins → truss → columns → footings → ground) and wind on
// the end wall (end wall → its posts → roof bracing, split at the ridge → the bracing of both long walls → footings),
// which is what the bracing is for — then, for a moment, what the first bay would do without it (03.10). Schematic:
// letters on the dimension lines and in the axis bubbles, no sizes or forces; every number on the page is the
// configurator's own. Reads the business configuration only, attaches nothing.

const WIDE_SHEET = '(min-width: 1200px)';
const watchWideSheet = (changed: () => void) => {
  const query = window.matchMedia(WIDE_SHEET);
  query.addEventListener('change', changed);
  return () => query.removeEventListener('change', changed);
};

/** A dash or a «·» keeps to the word before it, so no line of a step's text or caption starts with one (04.10); a short
 *  word keeps to the word after it, so none ends a line (10.10, audit F103: «стін; у / торцевій») */
const keepMarks = (text: string) => keepShortWords(text.replaceAll(' — ', '\u00A0— ').replaceAll(' · ', '\u00A0· '));
/** The whole frame says what it is, as the other views do (10.10, audit F38): «Каркас, прогони й в’язі» read as step 3
 *  already on, and nothing by the drawing said the scheme is preliminary */
const OVERVIEW_CAPTION = 'Каркас · попередня схема';

type TourStep = { title: string; text: string; caption: string; focus: Pt; zoom: number };

/** The legend above the drawing in the two load steps: its links light one after another, with the drawing */
const snowChain = (truss: boolean) => ['Покрівля', 'Прогони', truss ? 'Ферма' : 'Ригель рами', 'Колони', 'Фундаменти', 'Ґрунт'];
const WIND_CHAIN = ['Торцева стіна', 'Стійки фахверку', 'В’язі покрівлі', 'В’язі стін', 'Фундаменти'];
/** The wind's links that are the bracing: they step back while the leaning bay shows what they prevent */
const BRACE_LINKS = new Set([2, 3]);
/** How long each step holds (03.10): long enough for what it builds — the wind's chain and its leaning bay the longest */
export const FRAME_TOUR_DURATIONS = [4200, 4800, 5200, 6400, 7600] as const;
const at = (index: number) => ({ '--n': index }) as CSSProperties;
/** An arrow's own beat in the falling snow and the wind's gusts */
const beat = (index: number) => ({ '--k': index }) as CSSProperties;

/** The frame drawing's model from the business configuration: its geometry, the five steps and the title block's words —
 *  for the configurator's «Каркас» view (07.10). Without a configurator on the page (HOME) it draws `example`. */
export function useFrameTourModel(example: ConfiguratorState = DEFAULT_CONFIGURATOR_STATE) {
  const inquiry = useHangarInquiryContext();
  const state = inquiry?.state ?? example;
  const domain = useMemo(() => deriveDomainModel(state), [state]);
  const wide = useSyncExternalStore(watchWideSheet, () => window.matchMedia(WIDE_SHEET).matches, () => false);
  const g = useMemo(() => frameGeometry(domain, wide ? ROW_GAP_WIDE : ROW_GAP), [domain, wide]);
  const summary = deriveSummary(domain);
  // the sizes said as the visitor gave them, one rule with the sheet and the stamp (08.10, audit): their own, the
  // example's, or an orientation while they look for theirs
  const provenance = sizesProvenance(domain);
  const where = { own: 'у вашій конфігурації', example: 'у прикладі', approx: 'орієнтовно' }[provenance];

  const steps: TourStep[] = [
    // With a centre row the width between the outer axes holds two spans, so it is not called the span (owner, 03.10)
    g.centre
      ? {
        title: 'Ширина L',
        text: keepMarks(`L — ${metres(g.W)} між осями крайніх колон А і В ${where}. Центральний ряд Б ділить її на два прольоти. H — висота стіни.`),
        caption: 'Ширина між крайніми колонами',
        ...g.cameras.span,
      }
      : {
        title: 'Проліт L',
        text: keepMarks(`Проліт L — відстань між осями крайніх колон А і Б: ${metres(g.W)} ${where}. Усередині колон немає. H — висота стіни.`),
        caption: 'Проліт між крайніми колонами',
        ...g.cameras.span,
      },
    {
      title: g.truss ? 'Ферма' : 'Рама',
      text: keepMarks(summary.structuralVisualizationDescription),
      caption: keepMarks(summary.structuralVisualizationLabel),
      ...g.cameras.frame,
    },
    {
      title: 'Прогони й в’язі',
      text: keepMarks(`Прогони лежать на ${g.truss ? 'вузлах ферм' : 'рамах'} і несуть покрівлю, стінові прогони — обшивку стін; у торцевій стіні їх тримають стійки фахверку. В’язі в крайньому кроці зв’язують рами між собою, щоб каркас тримав форму вздовж будівлі. Крок рам a уточнює розрахунок.`),
      caption: 'Прогони й в’язі в крайньому кроці рам',
      ...g.cameras.bays,
    },
    {
      title: 'Сніг на покрівлі',
      text: keepMarks(`Сніг тисне на покрівлю. Кожна ${g.truss ? 'ферма' : 'рама'} збирає його зі своєї смуги — по половині кроку з обох боків: прогони передають навантаження на ${g.truss ? 'ферму' : 'раму'}, вона — на колони, колони — на фундаменти, а ті — у ґрунт.`),
      caption: 'Шлях навантаження від снігу',
      ...g.cameras.snow,
    },
    {
      title: 'Вітер у торець',
      text: keepMarks('Вітер тисне на торцеву стіну вздовж будівлі. Стійки фахверку передають зусилля на фундаменти й на в’язі покрівлі, а ті — через в’язі обох поздовжніх стін на фундаменти. Без в’язей рами схилилися б уздовж будівлі, як доміно, — в’язі тримають їх рівно.'),
      caption: 'Шлях навантаження від вітру',
      ...g.cameras.wind,
    },
  ];
  /** The title block's «Що показано»: every caption laid out in one cell, only the shown one visible — the cell is as
   *  tall as the longest at any width, so the sheet no longer changes height from step to step (04.10) */
  const captions = [OVERVIEW_CAPTION, ...steps.map((item) => item.caption)];
  return { g, summary, steps, captions };
}

/** A node of the front frame the configurator's «Каркас» view lets the visitor open (07.10) */
export type FrameNode = { id: string; title: string; text: string; at: Pt; focus: Pt; zoom: number };

/** The camera on a node: pushed in close, the node and a little round it in the window */
function nodeShot(at: Pt) {
  return shot(camera(at, 2.4, around(at, 60)));
}

/** The nodes, in the order they are offered. Schematic words only — what the node does and that the project decides how it
 *  is made; Сергій Іванович reads them before they are final. */
export function frameNodes(g: ReturnType<typeof frameGeometry>): FrameNode[] {
  const { nodePoints: at, truss } = g;
  const list: (FrameNode | null)[] = truss
    ? [
      { id: 'heel', title: 'Опорний вузол', at: at.heel, ...nodeShot(at.heel), text: 'Тут ферма спирається на колону: усе, що ферма зібрала з покрівлі, разом зі снігом, переходить у колону. Як з’єднати ферму з колоною, визначає проєкт.' },
      { id: 'ridge', title: 'Коньковий вузол', at: at.ridge, ...nodeShot(at.ridge), text: 'Верх ферми, де сходяться обидва схили. Велику ферму можна виготовити двома половинами й з’єднати тут на монтажі, щоб її було легше привезти. Чи буде стик, вирішує проєкт.' },
      at.web && { id: 'web', title: 'Вузол решітки', at: at.web, ...nodeShot(at.web), text: 'Тут розкоси сходяться з нижнім поясом. Осі стрижнів зводять в одну точку: тоді ферма працює на розтяг і стиск, а не на згин.' },
      at.purlin && { id: 'purlin', title: 'Прогін на вузлі', at: at.purlin, ...nodeShot(at.purlin), text: 'Прогони кладуть у вузли верхнього пояса: вага покрівлі й снігу приходить прямо у вузол, а не в середину стрижня, де пояс згинався б.' },
      { id: 'base', title: 'База колони', at: at.base, ...nodeShot(at.base), text: 'Колона стоїть на фундаменті через опорну плиту з анкерами. Тип фундаменту й анкерів визначає проєктувальник за ґрунтом і навантаженнями.' },
    ]
    : [
      { id: 'heel', title: 'Карнизний вузол', at: at.heel, ...nodeShot(at.heel), text: 'Тут ригель рами з’єднується з колоною. Вузол жорсткий: він тримає форму рами, тому біля нього ригель роблять вищим.' },
      { id: 'ridge', title: 'Коньковий вузол', at: at.ridge, ...nodeShot(at.ridge), text: 'Верх рами, де сходяться два ригелі. Тут їх з’єднують на монтажі; як саме, визначає проєкт.' },
      { id: 'base', title: 'База колони', at: at.base, ...nodeShot(at.base), text: 'Колона стоїть на фундаменті через опорну плиту з анкерами. Тип фундаменту й анкерів визначає проєктувальник за ґрунтом і навантаженнями.' },
    ];
  // no short word left at a line's end (10.10, audit F103: «половинами й / з’єднати»)
  return list.filter((item): item is FrameNode => Boolean(item)).map((item) => ({ ...item, text: keepShortWords(item.text) }));
}

/** A dimension's words along its line (10.10): turned with it, on its outer side, letter, value and answer on one
 *  baseline (frame-tour.css .ft-dim-text). The answer keyed by itself, so a new one comes up anew. */
function DimText({ label }: Readonly<{ label: DimLabel }>) {
  const valueClass = label.answer ? 'ft-value ft-answer' : 'ft-value';
  const y = label.side === 'below' ? LETTER_GAP : -LETTER_GAP;
  const words = `${label.letter ?? ''}${label.value ?? ''}${label.note ?? ''}`;
  return (
    <g className="ft-dim-word" transform={`translate(${svgNumber(label.x)} ${svgNumber(label.y)}) rotate(${label.angle.toFixed(2)})`}>
      {/* the field's paint round the words, under them (frame-tour.css .ft-dim-halo) */}
      <text className="ft-dim-halo" data-side={label.side} y={y} aria-hidden="true">{words}</text>
      <text
        className={label.letter ? 'ft-letter ft-dim-text' : 'ft-letter ft-dim-text ft-value'}
        data-side={label.side}
        data-cap={label.letter ? 'letter' : 'value'}
        y={y}
      >
        {label.letter}
        {label.value && (label.letter ? <tspan className={valueClass}>{label.value}</tspan> : <tspan key={String(label.answer)} className={label.answer ? 'ft-answer' : undefined}>{label.value}</tspan>)}
        {label.note && <tspan key={label.note} className="ft-value ft-answer">{label.note}</tspan>}
      </text>
    </g>
  );
}

/** The legend, the camera's window with the drawing, and the progress bars: the picture of the frame tour, in the
 *  section's sheet or in the configurator's (07.10). With `nodes`, the front frame's nodes are marked on the frame's
 *  step and the chosen one is circled; the camera is the caller's (`active`). */
export function FrameTourStage({
  g,
  summary,
  visualRef,
  size,
  active,
  step,
  run,
  count,
  nodes,
  node,
  onNode,
}: Readonly<{
  g: ReturnType<typeof frameGeometry>;
  summary: ReturnType<typeof deriveSummary>;
  visualRef: RefObject<HTMLDivElement | null>;
  size: StageSize | null;
  active: TourFocus | undefined;
  step: number;
  run: number;
  count: number;
  nodes?: readonly FrameNode[];
  node?: string | null;
  onNode?: (id: string) => void;
}>) {
  // A node's target on the drawing (10.10, audit F119): about 30 px across on the screen — on a phone the 40 units it was
  // came to 17–23 px — never less than those 40 units, and never reaching a neighbour's: under half the way to the
  // nearest. The screen's pixels to a unit, as frameStageTransform scales the picture.
  const pxPerUnit = size ? Math.min(size.width / VIEW.width, size.height / VIEW.height) * (active?.zoom ?? 1) : 0;
  const hitRadius = (at: Pt) => {
    const nearest = Math.min(...(nodes ?? []).filter((other) => other.at !== at).map((other) => Math.hypot(other.at[0] - at[0], other.at[1] - at[1])));
    return Math.min(Math.max(20, pxPerUnit ? 15 / pxPerUnit : 0), nearest / 2 - 1);
  };
  return (
    <>
          {/* The legend, in its own band above the camera's window, so it never covers the drawing: both chains and the note
              always laid out there, so the band is as tall as the tallest and nothing moves from step to step */}
          <div className="ft-legend" aria-hidden="true">
            <ol className="ft-chain" data-load="snow">
              {snowChain(g.truss).map((link, index) => <li key={link} style={at(index)}>{link}</li>)}
            </ol>
            <ol className="ft-chain" data-load="wind">
              {WIND_CHAIN.map((link, index) => <li key={link} style={at(index)} data-brace={BRACE_LINKS.has(index) || undefined}>{link}</li>)}
            </ol>
            <p className="ft-note">Деформацію показано умовно, у{'\u00A0'}збільшеному масштабі</p>
            {/* the drawing's note on what it does not decide (10.10): the footings are a type hint, the designer's to choose —
                in the band the loads' chains take on their own steps, so it costs the sheet no height */}
            <p className="ft-remark">Фундаменти показано умовно</p>
          </div>
          {/* the camera's window: the picture's own proportion (on a phone the legend's band sits above it), in a slot that
              on a computer is the height the sheet leaves under the legend, so the window fits it whole (09.10, F15) */}
          <div className="ft-slot">
          <div className="ft-window" ref={visualRef}>
            <div className="dn-stage is-drawing" style={{ transform: frameStageTransform(size, active) }}>
              <svg className="ft-drawing" style={pxPerUnit ? ({ '--ft-u': (1 / pxPerUnit).toFixed(3) } as CSSProperties) : undefined} viewBox={`0 0 ${VIEW.width} ${VIEW.height}`} preserveAspectRatio="xMidYMid meet" role="img" aria-label={`Схема каркаса: ${summary.structuralVisualizationLabel.toLowerCase()}, ${g.centre ? 'ширина' : 'проліт'} ${metres(g.W)}; шлях навантаження від снігу й вітру; фундаменти показано умовно`}>
                <defs>
                  {/* along a tail, from its near end to nothing: every tail runs up and right, so one direction serves all */}
                  {(['ink', 'thin', 'lit'] as const).map((kind) => (
                    <linearGradient key={kind} id={`ft-tail-${kind}`} x1="0" y1="1" x2="1" y2="0">
                      <stop offset="0" className={`ft-tail-stop-${kind}`} />
                      <stop offset="1" className={`ft-tail-stop-${kind}`} stopOpacity="0" />
                    </linearGradient>
                  ))}
                  <marker id="ft-dot" viewBox="0 0 6 6" refX="3" refY="3" markerWidth="6" markerHeight="6" markerUnits="userSpaceOnUse"><circle className="ft-dot" cx="3" cy="3" r="1.7" /></marker>
                  <filter id="ft-glow" x="-10%" y="-10%" width="120%" height="120%">
                    <feGaussianBlur stdDeviation="2.2" result="blur" />
                    <feMerge><feMergeNode in="blur" /><feMergeNode in="SourceGraphic" /></feMerge>
                  </filter>
                </defs>
                <path className="ft-slab" d={g.slab} />
                <path className="ft-ground" d={g.groundHatch} />
                {g.footings.map((d) => <path key={d} className="ft-footing" d={d} />)}
                {/* where the columns and posts stand on their pedestals, at the ground */}
                <path className="ft-footing-top" d={g.footingTops} />
                {/* the axes across the span run through the front columns, under them */}
                <g className="ft-part" data-part="1">
                  <path className="ft-axis" d={g.spanAxes} />
                </g>
                {/* the structure, back to front */}
                <path className="ft-back" data-build-stage="columns" pathLength={1} d={g.backColumns} />
                <path className="ft-back" data-build-stage="roof" pathLength={1} d={`${g.backRoofs}${g.longitudinals}${g.farEnd}`} />
                {g.tails.back.map((d) => <path key={d} className="ft-back ft-tail" d={d} />)}
                {/* the gates and the door on the near end wall, as the configurator places them (04.10) */}
                {g.openingOutlines && <path className="ft-opening" d={g.openingOutlines} />}
                <g className="ft-part" data-part="3">
                  <path className="ft-thin" pathLength={1} d={`${g.purlins}${g.girts}`} />
                  {g.tails.thin.map((d) => <path key={d} className="ft-thin ft-tail" d={d} />)}
                  <path className="ft-post" pathLength={1} d={g.posts} />
                  <path className="ft-brace ft-brace-far" pathLength={1} d={g.farBracing} />
                  <path className="ft-brace" pathLength={1} d={g.wallBracing} />
                  <path className="ft-brace" pathLength={1} d={g.roofBracing} />
                  {g.laterBracing && <path className="ft-brace ft-brace-far" pathLength={1} d={g.laterFarBracing} />}
                  {g.laterBracing && <path className="ft-brace" pathLength={1} d={g.laterBracing} />}
                  <path className="ft-dim" d={g.bayDim} />
                  <DimText label={g.dimLabels.a} />
                </g>
                {/* the front columns belong to the span and to the frame */}
                <g className="ft-part" data-part="1 2">
                  <path className="ft-member" pathLength={1} d={g.frontColumns} />
                </g>
                <g className="ft-part" data-part="1">
                  <path className="ft-dim" pathLength={1} d={g.spanDim} />
                  {g.dimLabels.L.map((label) => <DimText key={label.key} label={label} />)}
                  <path className="ft-dim" d={g.heightDim} />
                  <DimText label={g.dimLabels.H} />
                  {g.spanBubbles.map(({ label, at: [x, y] }) => (
                    <g key={label} className="ft-bubble"><circle cx={svgNumber(x)} cy={svgNumber(y)} r={11} /><text x={svgNumber(x)} y={svgNumber(y + 5)}>{label}</text></g>
                  ))}
                </g>
                <g className="ft-part" data-part="2">
                  <path className="ft-member" pathLength={1} d={g.frontRoof} />
                </g>
                {/* the visitor's answer on the columns, on the overview only: L drawn over in copper — keyed by the answer,
                    so a new one draws anew — and with a centre row the row lit */}
                {g.clear.answered && (
                  <g key={`${g.clear.answer}-${g.centre}`} className="ft-clear" aria-hidden="true">
                    {g.clear.centreRow && <path className="ft-clear-row" pathLength={1} d={g.clear.centreRow} />}
                    <path className="ft-clear-line" pathLength={1} d={g.answerDim} />
                  </g>
                )}

                {/* the members named, for the frame and the bays */}
                {([['2', g.tags.frame], ['3', g.tags.bays]] as const).map(([part, list]) => (
                  <g key={part} className="ft-tags" data-tags={part} aria-hidden="true">
                    {list.map((item) => (
                      <g key={item.label}>
                        <path className="ft-leader" d={item.d} markerStart="url(#ft-dot)" />
                        {/* the halo first, as text of its own (frame-tour.css .ft-tag-halo) */}
                        {['ft-tag-halo', 'ft-tag'].map((name) => (
                          <text key={name} className={name} x={svgNumber(item.x)} y={svgNumber(item.y)} textAnchor={item.anchor}>
                            {item.lines.length > 1
                              ? item.lines.map((row, index) => <tspan key={row} x={svgNumber(item.x)} dy={index ? '1.1em' : undefined}>{row}</tspan>)
                              : item.label}
                          </text>
                        ))}
                      </g>
                    ))}
                  </g>
                ))}

                {/* the front frame's nodes, on the frame's step (07.10): a pointer opens one; the buttons under the
                  drawing are the way for the keyboard and a screen reader */}
                {nodes && (
                  <g className="ft-nodes" aria-hidden="true">
                    {nodes.map((item, index) => (
                      <g key={item.id} className="ft-node" data-on={node === item.id || undefined} onClick={() => onNode?.(item.id)}>
                        <circle className="ft-node-hit" cx={svgNumber(item.at[0])} cy={svgNumber(item.at[1])} r={svgNumber(hitRadius(item.at))} />
                        {/* numbered as the buttons under the drawing are */}
                        <g className="ft-node-mark" style={{ transformOrigin: `${svgNumber(item.at[0])}px ${svgNumber(item.at[1])}px` }}>
                          <circle className="ft-node-ring" cx={svgNumber(item.at[0])} cy={svgNumber(item.at[1])} r={9} />
                          <text className="ft-node-number" x={svgNumber(item.at[0])} y={svgNumber(item.at[1] + 3.6)}>{index + 1}</text>
                        </g>
                      </g>
                    ))}
                  </g>
                )}
                {/* snow: the links light in turn (--n), as the legend does, and the drops run on each link as it lights */}
                <g className="ft-load" data-load="snow" aria-hidden="true">
                  <path className="ft-link ft-plane" style={at(0)} d={g.snowStrip} />
                  <path className="ft-link ft-edge" style={at(0)} d={g.stripEdges} />
                  {g.snowArrows.map((d, index) => <path key={d} className="ft-arrows" style={beat((index * 3) % 8)} d={d} />)}
                  <path className="ft-link" style={at(1)} d={g.stripPurlins} />
                  <path className="ft-link" style={at(2)} d={g.snowFrame} />
                  <path className="ft-link" style={at(3)} d={g.snowColumns} />
                  <path className="ft-link ft-link-footing" style={at(4)} d={g.snowFootings} />
                  <path className="ft-link" style={at(5)} d={g.snowGround} />
                  {g.snowFlow.map(({ d, link }) => <path key={d} className="ft-flow" style={at(link)} d={d} />)}
                </g>
                {/* wind: the same, then the bracing steps back while the first bay leans as it would without it */}
                <g className="ft-load" data-load="wind" aria-hidden="true">
                  <path className="ft-link ft-plane" style={at(0)} d={g.endWall} />
                  {g.windArrows.map((d, index) => <path key={d} className="ft-arrows ft-arrows-wind" style={beat((Math.floor(index / 3) + 2 * (index % 3)) % 3)} d={d} />)}
                  <path className="ft-link" style={at(1)} d={g.windPosts} />
                  <path className="ft-link" style={at(2)} data-brace="" d={g.roofBracing} />
                  <path className="ft-link" style={at(3)} data-brace="" d={`${g.wallBracing}${g.farBracing}`} />
                  <path className="ft-link ft-link-footing" style={at(4)} d={g.braceFootings} />
                  <path className="ft-link" style={at(4)} d={g.windGround} />
                  {g.windFlow.map(({ d, link }) => <path key={d} className="ft-flow" style={at(link)} data-brace={BRACE_LINKS.has(link) ? '' : undefined} d={d} />)}
                  <path className="ft-ghost" d={g.ghost} />
                </g>
              </svg>
            </div>
          </div>
          </div>
          <TourProgress count={count} step={step} run={run} className="ft-progress" />
    </>
  );
}
