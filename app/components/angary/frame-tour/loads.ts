import { DIR, type P3 } from '../dimetric';
import { type FrameSheet, WIND, clamp, svgNumber } from './sheet';
import type { FrameMembers } from './members';

/** How far the first bay leans in the racking ghost, in bays — enlarged, as the note on the sheet says (03.10) */
export const LEAN = 0.3;

export function frameLoads(sheet: FrameSheet, members: FrameMembers) {
  const { W, E, R, s, truss, centre, roofZ, columnXs, postXs, purlinXs, k, xy, p, line } = sheet;
  const { roofBracing, postFootings, footingPath, columnsAt, roofAt, groundUnder } = members;

  // ── snow, followed through one frame (the second): the strip of roof it carries — half a bay either side — then
  //    its purlins, the frame, its columns, footings and the ground ──
  const [s0, s1] = [s / 2, (3 * s) / 2];
  // one path per arrow, so each can fall on its own beat
  const snowArrows = [0.72, 1.28].flatMap((t) => [0.17, 0.38, 0.62, 0.83].map((f) => {
    const [ax, ay] = xy([W * f, t * s, roofZ(W * f)]);
    return `M${svgNumber(ax)},${svgNumber(ay - 26)}V${svgNumber(ay - 4)}M${svgNumber(ax - 3.5)},${svgNumber(ay - 10)}L${svgNumber(ax)},${svgNumber(ay - 4)}L${svgNumber(ax + 3.5)},${svgNumber(ay - 10)}`;
  }));
  const plane = (...points: P3[]) => `M${points.map(p).join('L')}Z`;
  const snowStrip = `${plane([0, s0, E], [W / 2, s0, R], [W / 2, s1, R], [0, s1, E])}${plane([W / 2, s0, R], [W, s0, E], [W, s1, E], [W / 2, s1, R])}`;
  const stripEdges = `${line([0, s0, E], [W / 2, s0, R], [W, s0, E])}${line([0, s1, E], [W / 2, s1, R], [W, s1, E])}`;
  const stripPurlins = purlinXs.map((x) => line([x, s0, roofZ(x)], [x, s1, roofZ(x)])).join('');
  const snowFootings = columnXs.map((x) => footingPath(x, s)).join('');
  // The drops, one run per link, each starting when its link lights (--n): along the purlins to the frame, down the
  // frame to the eaves, down the columns, into the footings — the load front moves with the legend
  const snowFlow: { d: string; link: number }[] = [
    ...purlinXs.flatMap((x) => [line([x, s0, roofZ(x)], [x, s, roofZ(x)]), line([x, s1, roofZ(x)], [x, s, roofZ(x)])]).map((d) => ({ d, link: 1 })),
    // with a centre row, down the vertical under the ridge too, to the node column Б stands under (04.10)
    { d: `${line([W / 2, s, R], [0, s, E])}${line([W / 2, s, R], [W, s, E])}${centre ? line([W / 2, s, R], [W / 2, s, E]) : ''}`, link: 2 },
    { d: columnXs.map((x) => line([x, s, E], [x, s, 0])).join(''), link: 3 },
    { d: columnXs.map((x) => line([x, s, 0], [x, s, -1])).join(''), link: 4 },
  ];

  // ── wind on the near end wall, along the building: the end wall → its posts, which stand on footings and hand the
  //    rest up to the roof bracing → the roof bracing, split at the ridge → the bracing of both long walls → footings ──
  const head = (tip: P3) => {
    const [tx, ty] = xy(tip);
    // the arrow points along +d; its head opens back along −d
    const [bx, by] = [tx - 8 * DIR[0], ty - 8 * DIR[1]];
    return `M${svgNumber(bx - 4 * DIR[1])},${svgNumber(by + 4 * DIR[0])}L${svgNumber(tx)},${svgNumber(ty)}L${svgNumber(bx + 4 * DIR[1])},${svgNumber(by - 4 * DIR[0])}`;
  };
  // Three rows of arrows up the wall — fewer on a low wall drawn small, where three piled their heads onto each other's
  // shafts (50 × 10 × 4, 04.10): rows at least ~2.5 heads apart across the arrows
  const rowsApart = (step: number) => E * step * k * Math.cos((41.42 * Math.PI) / 180);
  let windRows = [0.5];
  if (rowsApart(0.3) >= 20) windRows = [0.25, 0.55, 0.85];
  else if (rowsApart(0.45) >= 20) windRows = [0.3, 0.75];
  const windArrows = windRows.flatMap((h) => [0.2, 0.5, 0.8].map((f) => {
    const z = Math.min(E * h, roofZ(W * f) - 0.6);
    return `${line([W * f, -WIND, z], [W * f, -0.5, z])}${head([W * f, -0.5, z])}`;
  }));
  const endWall = plane([0, 0, 0], [W, 0, 0], [W, 0, E], [W / 2, 0, R], [0, 0, E]);
  // The end wall's verticals that take its wind: the posts and, with a centre row, column Б (04.10 — its wall purlins
  // bear on it too); Б's top is a node of the truss's bottom chord, so its drops run up to the eave line
  const windPosts = [...postXs.map((x) => ({ x, top: roofZ(x) })), ...(centre ? [{ x: W / 2, top: E }] : [])];
  const braceBases: P3[] = [[0, 0, 0], [0, s, 0], [W, 0, 0], [W, s, 0], ...windPosts.map(({ x }) => [x, 0, 0] as P3)];
  const braceFootings = [
    ...[0, W].flatMap((x) => [footingPath(x, 0), footingPath(x, s)]),
    ...postFootings.map(({ x, pad, pedestal }) => footingPath(x, 0, pad, pedestal)),
    ...(centre ? [footingPath(W / 2, 0)] : []),
  ].join('');
  // …and the wind's drops: each post from its middle up to the roof and down to its footing; along the roof bracing out
  // from the ridge to both eaves; down both walls' bracing; into the footings
  const windFlow = [
    { d: windPosts.map(({ x, top }) => `${line([x, 0, E / 2], [x, 0, top])}${line([x, 0, E / 2], [x, 0, 0])}`).join(''), link: 1 },
    { d: roofBracing, link: 2 },
    { d: [0, W].map((x) => `${line([x, s, E], [x, 0, 0])}${line([x, 0, E], [x, s, 0])}`).join(''), link: 3 },
    { d: braceBases.map(([x, d]) => line([x, d, 0], [x, d, -1])).join(''), link: 4 },
  ];
  // Without the bracing the frames would lean along the building like dominoes: the first bay as a ghost, its column
  // tops moved along +d by LEAN of a bay (shown enlarged), everything above them following
  const leaned = ([x, d, z]: P3): P3 => [x, d + LEAN * s * clamp(z / E, 0, 1), z];
  const ghostLine = (...points: P3[]) => line(...points.map(leaned));
  const ghost = [0, s].map((d) => [
    ...columnXs.map((x) => ghostLine([x, d, 0], [x, d, E])),
    ghostLine([0, d, E], [W / 2, d, R], [W, d, E]),
    truss ? ghostLine([0, d, E], [W, d, E]) : '',
  ].join('')).join('') + [[0, E], [W / 2, R], [W, E]].map(([x, z]) => ghostLine([x, 0, z], [x, s, z])).join('');

  return {
    braceBases,
    drawing: {
      windPosts: windPosts.map(({ x, top }) => line([x, 0, 0], [x, 0, top])).join(''),
      snowArrows, snowStrip, stripEdges, stripPurlins, snowFrame: roofAt(s), snowColumns: columnsAt(s), snowFootings,
      snowGround: groundUnder(columnXs.map((x) => [x, s, -1.1] as P3)), snowFlow,
      windArrows, endWall, braceFootings, windGround: groundUnder(braceBases.map(([x, d]) => [x, d, -1.1] as P3)), windFlow, ghost,
    },
  };
}
