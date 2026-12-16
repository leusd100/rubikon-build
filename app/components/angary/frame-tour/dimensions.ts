import { around, union, unit, type Box, type P3, type Pt, type Segment } from '../dimetric';
import {
  BUBBLE,
  BUBBLE_DOWN,
  DIM_A,
  DIM_Z,
  type FrameSheet,
  LETTER,
  LETTER_CAP,
  LETTER_GAP,
  VALUE_CAP,
  metres,
  svgNumber,
  pathOf,
  valueWidth,
} from './sheet';

/** A dimension's words along its line, on its outer side: the letter (italic), its value and an answer after it */
export type DimLabel = {
  key: string; x: number; y: number; angle: number; side: 'below' | 'above'; letter?: string; value?: string; note?: string;
  /** The figures say the visitor's answer on the columns: copper, as the note after L is */
  answer?: boolean;
  box: Box;
};

/** The axes across the span, lettered in sequence (ДСТУ Б А.2.4-4 skips none of these) */
const AXIS_LETTERS = ['А', 'Б', 'В'] as const;

/** A dimension line's 45° tick at a point on the sheet */
const tickAt = ([x, y]: Pt) => `M${svgNumber(x - 4)},${svgNumber(y + 4)}l8,-8`;

/** Each dimension's words along its line, at its middle, on its outer side a gap off it (10.10, owner: «розміри можна
 *  робити паралельно розмірних ліній»): L's and the spans' under their lines, H's left of its own reading upward, a's
 *  beside its line along the building. Their box — at a phone's sizes, turned with them — is what the cameras hold and
 *  the members' names keep clear of. */
function dimLabel(key: string, from: Pt, to: Pt, side: DimLabel['side'], words: Pick<DimLabel, 'letter' | 'value' | 'note' | 'answer'>): DimLabel {
  let angle = (Math.atan2(to[1] - from[1], to[0] - from[0]) * 180) / Math.PI;
  // readable from the bottom or the right, as a drawing's are: an upright line's words read upward (−90°)
  if (angle > 90) angle -= 180;
  if (angle < -90) angle += 180;
  const [x, y] = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2];
  const width = (words.letter ? LETTER * 0.62 * words.letter.length : 0) + valueWidth(`${words.value ?? ''}${words.note ?? ''}`);
  const height = words.letter ? LETTER_CAP : VALUE_CAP;
  const [top, bottom] = side === 'below' ? [LETTER_GAP, LETTER_GAP + height] : [-LETTER_GAP - height, -LETTER_GAP];
  const turn = (angle * Math.PI) / 180;
  const corners = [[-width / 2, top], [width / 2, top], [-width / 2, bottom], [width / 2, bottom]].map(([cx, cy]): Pt => [
    x + cx * Math.cos(turn) - cy * Math.sin(turn), y + cx * Math.sin(turn) + cy * Math.cos(turn),
  ]);
  return { key, x, y, angle, side, ...words, box: union(corners.map((corner) => around(corner, 1))) };
}

/**
 * The span's dimensions under the frame (10.10, owner): L between the outer columns' axes («розмірні лінії мають міряти
 * між центрами крайніх колон»), their extension lines down from under the footings; with a centre row in two rows («1
 * ряд буде показувати по 15 метрів, а 2-й ряд загальну суму») — the spans А–Б and Б–В under the frame, L under them,
 * Б's extension line to the first row only. The visitor's answer on the columns is on them («розмірні лінії об'єднати й
 * винести за межі ангару»): «· без колон» after L for their own «Так, без колон» — not for «Колони можна» on a portal
 * frame drawn without them — and with a centre row the spans' row, the answer's part (`answerDim`) in copper.
 */
function spanDimensions(sheet: FrameSheet) {
  const { W, centre, internalSupports, values, rowGap, xy, k, down } = sheet;
  const rowL = centre ? rowGap : 0;
  const [l0, l1] = [down([0, 0, DIM_Z], rowL), down([W, 0, DIM_Z], rowL)];
  const totalRow = `${pathOf(l0, l1)}${tickAt(l0)}${tickAt(l1)}`;
  const extensions = [0, W].map((x) => pathOf(xy([x, 0, -1.3]), down([x, 0, DIM_Z], rowL + 0.4 * k))).join('');
  const total = dimLabel('L', l0, l1, 'below', { letter: 'L', value: values.L, note: internalSupports === 'not-allowed' ? '\u00A0· без колон' : undefined });
  const lines: Segment[] = [[l0, l1], [xy([0, 0, -1.3]), down([0, 0, DIM_Z], rowL)], [xy([W, 0, -1.3]), down([W, 0, DIM_Z], rowL)]];
  if (!centre) return { rowL, spanDim: `${totalRow}${extensions}`, answerDim: `${totalRow}${extensions}`, labels: [total], lines };
  const spansRow = `${pathOf(xy([0, 0, DIM_Z]), xy([W, 0, DIM_Z]))}${[0, W / 2, W].map((x) => tickAt(xy([x, 0, DIM_Z]))).join('')}`
    + pathOf(xy([W / 2, 0, -1.3]), xy([W / 2, 0, DIM_Z]));
  const spans = [[0, W / 2], [W / 2, W]].map(([a, b], index) => dimLabel(`span-${index}`, xy([a, 0, DIM_Z]), xy([b, 0, DIM_Z]), 'below', {
    value: metres(b - a), answer: internalSupports !== 'unknown',
  }));
  return {
    rowL,
    spanDim: `${spansRow}${totalRow}${extensions}`,
    answerDim: spansRow,
    labels: [...spans, total],
    lines: [...lines, [xy([0, 0, DIM_Z]), xy([W, 0, DIM_Z])] as Segment],
  };
}

export function frameDimensions(sheet: FrameSheet) {
  const { W, E, s, values, roofZ, columnXs, xy, down, p, line, segment } = sheet;

  // Dimensions: the span L under the front frame, below its footings (as on a section — in front of them it crossed the
  // foundations, 03.10), the wall height H at the near-left column, the frame spacing a along the side. One way for all
  // three (owner, 09.10: «з цими розмірними лініями треба навести лад»): extension lines from what is measured to just
  // past the dimension line, a 45° tick at each end, and the letter at the line's middle on its outer side, a gap off it.
  // H had flat ticks and no lower extension line, a stood off past its line's end, L beside Б's bubble.
  const [hx, hy] = xy([-2.2, 0, 0]);
  const [, hty] = xy([-2.2, 0, E]);
  const heightDim = `M${svgNumber(hx)},${svgNumber(hy)}V${svgNumber(hty)}${tickAt([hx, hy])}${tickAt([hx, hty])}`
    + `${line([-0.9, 0, 0], [-2.6, 0, 0])}${line([-0.9, 0, E], [-2.6, 0, E])}`;
  // a's ticks at 45° to it in the ground's plane (10.10): the sheet's «/» of the other two lay along a's line, at 41°,
  // and did not show
  const groundTick = (point: P3) => {
    const [tx, ty] = unit([-1, 1, 0]);
    const length = Math.hypot(tx, ty);
    const [x, y] = xy(point);
    return `M${svgNumber(x - (tx / length) * 5.7)},${svgNumber(y - (ty / length) * 5.7)}l${svgNumber((2 * tx / length) * 5.7)},${svgNumber((2 * ty / length) * 5.7)}`;
  };
  const bayDim = `${line([W + DIM_A, 0, 0], [W + DIM_A, s, 0])}${groundTick([W + DIM_A, 0, 0])}${groundTick([W + DIM_A, s, 0])}`
    + `${line([W + 0.9, 0, 0], [W + DIM_A + 0.4, 0, 0])}${line([W + 0.9, s, 0], [W + DIM_A + 0.4, s, 0])}`;
  const span = spanDimensions(sheet);
  const { rowL, spanDim, answerDim } = span;

  // Coordinate axes, dash-dot, with their bubbles past the dimension lines (03.10): across the span in letters, one after
  // another as a drawing letters them (04.10) — А, Б on a clear span, А, Б, В with the centre row (Б) — down through
  // the front columns to under L. The axes along the building (1, 2, 3…) are not drawn (09.10, audit F89): the
  // configurator's sheet has one numbering, the steps' and the nodes' (07.10), and their hidden bubbles still pulled the
  // «Прогони й в’язі» camera back, leaving a sixth of its window empty on the right.
  // the bubbles past L, so its words keep the line's middle whatever axis runs there (09.10)
  const spanBubbles = columnXs.map((x, index) => ({ label: AXIS_LETTERS[index], at: down([x, 0, DIM_Z], rowL + BUBBLE_DOWN) }));
  const spanAxes = columnXs.map((x, index) => `M${p([x, 0, roofZ(x) + 0.7])}L${spanBubbles[index].at.map(svgNumber).join(',')}`).join('');

  const dimLabels = {
    L: span.labels,
    H: dimLabel('H', [hx, hy], [hx, hty], 'above', { letter: 'H', value: values.H }),
    a: dimLabel('a', xy([W + DIM_A, 0, 0]), xy([W + DIM_A, s, 0]), 'below', { letter: 'a' }),
  };
  const labelBoxes = { L: union(dimLabels.L.map((label) => label.box)), H: dimLabels.H.box, a: dimLabels.a.box };
  const bubbleBoxes = spanBubbles.map(({ at }) => around(at, BUBBLE + 2));
  const letterBoxes = [...dimLabels.L.map((label) => label.box), labelBoxes.H, labelBoxes.a];
  const dimLines: Segment[] = [
    ...span.lines,
    segment([W + DIM_A, 0, 0], [W + DIM_A, s, 0]), [[hx, hy], [hx, hty]], segment([-0.9, 0, E], [-2.6, 0, E]),
    segment([-0.9, 0, 0], [-2.6, 0, 0]), segment([W + 0.9, 0, 0], [W + DIM_A + 0.4, 0, 0]), segment([W + 0.9, s, 0], [W + DIM_A + 0.4, s, 0]),
  ];

  return {
    heightDim, bayDim, spanDim, answerDim, spanBubbles, spanAxes, dimLabels,
    hx, hy, hty, labelBoxes, bubbleBoxes, letterBoxes, dimLines,
  };
}

export type FrameDimensions = ReturnType<typeof frameDimensions>;
