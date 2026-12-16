import type { HangarDomainModel } from '../../../lib/configurator/domainModel';
import { formatNumber } from '../../../lib/configurator/formatNumber';
import {
  buildParametricModel,
  deriveBayLayout,
  ridgeHeightM,
  roofPurlinPositionsM,
  trussPanelNodesM,
} from '../../../lib/configurator/parametricModel';
import { roofHeight, unit, type P3, type Pt } from '../dimetric';
import { endWallFraming, sheetOpenings } from '../endWallFraming';

export const VIEW = { width: 720, height: 440 };
/** Bays drawn at most; a longer building runs on past them, its long lines dissolving into the distance (02.11) */
const BAYS = 3;
/** How far in front of the end wall the wind arrows start, m */
export const WIND = 5.5;
/** The span's dimension line: below the footings (1.1 m deep in the drawing), m */
export const DIM_Z = -2.6;
/** The frame spacing's dimension line: out from the side wall, m — 3 m since 10.10 (owner: «a трохи далі відвести»; at
 *  1.8 m it stood among the side wall's footings) */
export const DIM_A = 3;

/** The labels at their largest — a phone's (--ft-t 1.5 for the names, --ft-k 1.55 for the letters and bubbles), in the
 *  drawing's units: a camera that holds them there holds them everywhere (03.10: they must never leave the camera) */
export const TAG = 15 * 1.5;
export const LETTER = 19 * 1.55;
export const BUBBLE = 11 * 1.55;
/** A size's value beside its letter (10.10): upright, smaller than the letter — at a phone's largest, as LETTER */
const VALUE = 15 * 1.55;
/** A value's width: Manrope 600's figures, «м» and spaces run ~0.56 em */
export const valueWidth = (text: string) => text.length * VALUE * 0.56;
/** A dimension's words stand along its line (10.10, owner: «розміри можна робити паралельно розмірних ліній»): the
 *  heights of their capitals at a phone's sizes, which set how far they reach off the line */
export const LETTER_CAP = LETTER * 0.72;
export const VALUE_CAP = VALUE * 0.72;
/** With a centre row the span is dimensioned in two rows (10.10, owner: «2 ряди розмірних ліній»): the spans between
 *  the axes, then L — this far apart on the sheet, just the first row's figures between them (02.11, owner: the rows stood
 *  too far apart once the figures were set at a constant screen size, 13 px; on a phone 26 units are those 13 px) */
export const ROW_GAP = 26;
/** …and on a computer's sheet, where a unit is more than a screen pixel and the figures between the rows need less of them */
export const ROW_GAP_WIDE = 17;

/** Between a dimension line and its letter, and between L and the axes' bubbles past it */
export const LETTER_GAP = 6;
/** How far under the span's dimension line its axes' bubbles stand: past L (09.10) */
export const BUBBLE_DOWN = LETTER_GAP * 2 + LETTER * 0.72 + BUBBLE;

const fmt = (value: number) => formatNumber(value);
/** A size with its unit, never split from it (04.10) */
export const metres = (value: number) => `${fmt(value)}\u00A0м`;

export const svgNumber = (value: number) => value.toFixed(1);
export const clamp = (value: number, low: number, high: number) => Math.min(Math.max(value, low), high);

/** A path through points already on the sheet */
export const pathOf = (...points: readonly Pt[]) => `M${points.map(([x, y]) => [svgNumber(x), svgNumber(y)].join(',')).join('L')}`;

export function createFrameSheet(domain: HangarDomainModel, rowGap: number) {
  const { widthM: W, lengthM, eaveHeightM: E } = domain.dimensions;
  const R = ridgeHeightM(W, E, domain.roof.pitchDeg);
  const layout = deriveBayLayout(lengthM);
  const s = layout.spacingM;
  const bays = Math.min(layout.bayCount, BAYS);
  const continues = layout.bayCount > BAYS;
  // The sizes by their letters (10.10, owner): «L = 32 м», «H = 8 м» along their lines. The frame spacing a stays a
  // letter — the calculation sets it. An example's sizes too since the spans have their own row of figures: the title
  // block says whose sizes they are.
  const values = { L: `\u00A0=\u00A0${metres(W)}`, H: `\u00A0=\u00A0${metres(E)}` };
  const DEP = bays * s;
  const end = continues ? DEP + s * 0.45 : DEP;
  const truss = domain.structural.roofStructure === 'truss';
  const centre = domain.structural.scheme === 'centerSupport';
  const answered = domain.internalSupports !== 'unknown';
  const roofZ = roofHeight(W, E, R);
  const columnXs = centre ? [0, W / 2, W] : [0, W];
  // The configurator's own model: its gates and door on this end wall — on the same side of the centre as the general
  // view and the 3D show them, and only with walls in the request (09.10, sheetOpenings) — and the bays it braces
  const model = buildParametricModel(domain);
  const openings = sheetOpenings(model.openings, W, domain.scope.walls);
  // The end wall's posts (стійки фахверку) carry its wall purlins between the corner columns, about every 7 m (with a
  // centre row a post halves each span, 03.10) — and frame its gates, never standing in one (04.10, endWallFraming.ts)
  const framing = endWallFraming({ widthM: W, eaveM: E, centre, openings });
  const { postXs } = framing;
  // The configurator's own frame, so the two drawings show one hangar (03.10): purlins where its model puts them — on a
  // truss's top-chord nodes (between nodes the chord would carry them in bending), evenly on a portal rafter — the eave
  // and ridge lines being the longitudinals below; the truss's panels as the model divides them
  const purlinXs = roofPurlinPositionsM(W, domain.structural.roofStructure).filter((purlin) => purlin.kind === 'purlin').map((purlin) => purlin.xM);
  const panelXs = trussPanelNodesM(W).panelXsM;
  const frames = Array.from({ length: bays + 1 }, (_, index) => index * s);

  // Fit the frame with its footings, dimensions and the wind arrows into the sheet: room on top for the snow arrows,
  // under the span's dimension for its axes' bubbles, and right of the frame spacing's for its letter. The room right of
  // it for the frames' bubbles, no longer drawn since 09.10, is gone (10.10): it kept the hangar off to the left and
  // small in the snow's and the wind's windows (owner: «так далеко можна не віддаляти», «відцентрувати… наш об'єкт»).
  const extremes: P3[] = [
    [-0.9, -0.75, -1.1], [-3.6, 0, E / 2], [0, 0, DIM_Z], [W, 0, DIM_Z],
    [W * 0.2, -WIND, E * 0.25], [W * 0.8, -WIND, E * 0.25],
    [W + 0.75, -0.75, -1.1], [W + DIM_A, 0, 0], [W + DIM_A, DEP, 0], [W + 1.4, end, 0], [W + 0.75, DEP + 0.75, -1.1],
    [0, end, E + 0.8], [W / 2, end, R + 0.8], [W, end, E + 0.8], [W / 2, 0, R],
  ];
  const raw = extremes.map(unit);
  const [minX, maxX] = [Math.min(...raw.map(([x]) => x)), Math.max(...raw.map(([x]) => x))];
  const [minY, maxY] = [Math.min(...raw.map(([, y]) => y)), Math.max(...raw.map(([, y]) => y))];
  const fit = (reach: number, left = 22) => {
    // with a centre row, the spans' row under the frame above L's
    const pad = { left, right: 22 + reach, top: 32, bottom: 10 + BUBBLE_DOWN + BUBBLE + (centre ? rowGap : 0) };
    const k = Math.min((VIEW.width - pad.left - pad.right) / (maxX - minX), (VIEW.height - pad.top - pad.bottom) / (maxY - minY));
    return {
      k,
      ox: pad.left + (VIEW.width - pad.left - pad.right - (maxX - minX) * k) / 2 - minX * k,
      oy: pad.top + (VIEW.height - pad.top - pad.bottom - (maxY - minY) * k) / 2 - minY * k,
    };
  };
  // H's words stand left of its line, a phone's capitals off it: where a wide, low hangar leaves them less room than
  // that, the picture gives it (10.10, QA: 50 × 60 × 4 on a 360 px phone cut «H = 4 м» at the edge)
  const first = fit(LETTER_GAP + LETTER * 0.72);
  const hWordsLeft = first.ox + unit([-2.2, 0, 0])[0] * first.k - LETTER_GAP - LETTER_CAP;
  const { k, ox, oy } = fit(LETTER_GAP + LETTER * 0.72, 22 + Math.max(0, 22 - hWordsLeft));
  const xy = (point: P3) => { const [x, y] = unit(point); return [ox + x * k, oy + y * k] as const; };
  const down = (point: P3, by: number): Pt => {
    const [x, y] = xy(point);
    return [x, y + by];
  };
  const p = (point: P3) => xy(point).map(svgNumber).join(',');
  const line = (...points: P3[]) => `M${points.map(p).join('L')}`;
  const segment = (a: P3, b: P3) => [xy(a), xy(b)] as const;

  return {
    W, lengthM, E, R, s, bays, continues, values, DEP, end, truss, centre, answered,
    roofZ, columnXs, model, openings, framing, postXs, purlinXs, panelXs, frames,
    k, xy, down, p, line, segment, rowGap, internalSupports: domain.internalSupports,
  };
}

export type FrameSheet = ReturnType<typeof createFrameSheet>;
