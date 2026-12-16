import { around, union, type Box, type P3, type Pt, type Segment } from '../dimetric';
import { BUBBLE, DIM_A, DIM_Z, type FrameSheet, WIND } from './sheet';
import { camera, shot } from './camera';
import type { FrameDimensions } from './dimensions';
import type { FrameMembers } from './members';
import { LEAN } from './loads';
import { placeTag, roofLabelPurlins, segmentsOf } from './labels';

export function frameViews(sheet: FrameSheet, members: FrameMembers, dimensions: FrameDimensions, braceBases: readonly P3[]) {
  const { W, E, R, s, end, truss, roofZ, columnXs, framing, postXs, purlinXs, panelXs, xy, down, segment } = sheet;
  const {
    columnsAt, roofAt, backFrames, longitudinals, farEnd, purlins, girts, posts,
    wallBracing, farBracing, roofBracing, laterBracing, laterFarBracing, footings,
  } = members;
  const { hx, hy, hty, spanBubbles, labelBoxes, bubbleBoxes, letterBoxes, dimLines } = dimensions;

  // ── the steps' cameras and the members' names ──
  const lines = [...dimLines];
  const taken: Box[] = [...footings.map((footing) => footing.box), ...bubbleBoxes, ...letterBoxes];
  const pointsBox = (points: readonly P3[]) => union(points.map((point) => around(xy(point), 0)));
  const frontFrame = pointsBox([[0, 0, 0], [W, 0, 0], [0, 0, E], [W, 0, E], [W / 2, 0, R]]);

  const spanCamera = camera(xy([W / 2, 0, E * 0.4]), 1.3, union([
    frontFrame, pointsBox(columnXs.map((x) => [x, 0, roofZ(x) + 0.7] as P3)),
    ...spanBubbles.map(({ at }) => around(at, BUBBLE + 2)), labelBoxes.L, labelBoxes.H,
  ]));

  // the front frame's nodes the configurator's «Каркас» view opens (07.10): the heel over the left column, the ridge,
  // on a truss a node of the bottom chord near the left quarter and a purlin's node on the right slope, and the right
  // column's base — placed before the members' names, which keep clear of their markers
  const bottomNodes = panelXs.slice(1, -1).filter((_, index) => index % 2 === 1);
  const nearest = (xs: readonly number[], to: number) => xs.reduce((best, x) => (Math.abs(x - to) < Math.abs(best - to) ? x : best));
  const purlinNode = purlinXs.length > 0 ? nearest(purlinXs, W * 0.7) : null;
  const nodePoints = {
    heel: xy([0, 0, E]),
    ridge: xy([W / 2, 0, R]),
    web: truss && bottomNodes.length > 0 ? xy([nearest(bottomNodes, W / 4), 0, E]) : null,
    purlin: truss && purlinNode !== null ? xy([purlinNode, 0, roofZ(purlinNode)]) : null,
    base: xy([W, 0, 0]),
  };
  const nodeBoxes = Object.values(nodePoints).filter((point): point is Pt => point !== null).map((point) => around(point, 16));

  const frameFocus = xy([W / 2, 0, E * 0.6]);
  // pushed in as far as the front frame and its names allow (10.10, QA: at 1.2 the frame, smaller in the picture since its
  // dimensions took two rows, left its nodes 22 px apart on a 320 px phone, their targets under 23 px)
  const frameBase = camera(frameFocus, 1.6, frontFrame);
  const roofTagAt = [0.3, 0.22, 0.4].map((t) => xy([W * t, 0, roofZ(W * t)]));
  // the names keep clear of the nodes' markers only here; the section's own tour had none
  const frameTaken = [...taken, ...nodeBoxes];
  const frameTags = [
    placeTag(truss ? 'ферма' : 'ригель рами', roofTagAt.map((from) => ({ from, leaders: [[-24, -30], [-30, -18], [-14, -40], [24, -34]] as Pt[] })), frameBase.view, frameTaken, lines),
    // to the left of the right column, inside the frame: to its right the camera's edge cut it on phones (03.10)
    placeTag('колона', [0.3, 0.5, 0.7].map((t) => ({ from: xy([W, 0, E * t]), leaders: [[-30, 12], [-30, -12], [-24, 26]] as Pt[] })), frameBase.view, frameTaken, lines),
  ];
  const frameCamera = camera(frameFocus, 1.6, union([frontFrame, ...frameTags.map((tag) => tag.box)]));

  const baysFocus = xy([W * 0.86, s, E * 0.6]);
  const baysEssentials = union([
    pointsBox([[W, 0, 0], [W, s, 0], [W, 0, E], [W, s, E], [W / 2, 0, R], [W / 2, s, R], ...postXs.map((x) => [x, 0, roofZ(x)] as P3)]),
    labelBoxes.a,
  ]);
  const baysBase = camera(baysFocus, 1.5, baysEssentials);
  const sideWall = [1.6, 2.2, 2.8].filter((t) => t * s < end);
  // the end wall's wall purlins, from the right, the lower first, each at its middle: where a name can sit on one
  // without crossing a post's footing; the short pieces beside a gate last
  const bands = [...framing.girts].sort((a, b) => Number(a.to - a.from < 2) - Number(b.to - b.from < 2) || b.from - a.from || a.z - b.z);
  // the members this step lights — purlins, wall purlins, posts and all its bracing: its names keep off them where they can
  const bars = segmentsOf(`${purlins}${girts}${posts}${wallBracing}${farBracing}${roofBracing}${laterBracing}${laterFarBracing}`);
  // On this step the span's bubbles and the L and H letters are not shown: they do not hold its names off the ground
  // under the end wall (10.10). The rest of the drawing's lines the names keep clear of where they can.
  const bayTaken: Box[] = [...footings.map((footing) => footing.box), labelBoxes.a];
  // a name keeps off this step's own dimension, a; the span's and the height's are grey here, among the drawing's
  // other lines, which a name crosses only where no clearer place is
  const bayLines: Segment[] = [segment([W + DIM_A, 0, 0], [W + DIM_A, s, 0]), segment([W + 0.9, 0, 0], [W + DIM_A + 0.4, 0, 0]), segment([W + 0.9, s, 0], [W + DIM_A + 0.4, s, 0])];
  const greyLines = [...segmentsOf(`${backFrames}${longitudinals}${farEnd}${columnsAt(0)}${roofAt(0)}`), ...dimLines];
  // Keep bracing leaders horizontal so they cannot read as extensions of a diagonal; place roof names above
  // the ridge-side purlins (owner visual review, 05.11), with a first-bay fallback for short buildings.
  const tagPurlins = roofLabelPurlins(purlinXs, W);
  // Placed one after another, each keeping off the ones before it: the end wall's posts before its wall purlins (19.11).
  // The posts' name has a few places by the posts; the purlins' has the side wall too. With a door in a 12 m end wall the
  // purlins' name took the posts' place under it, and «стійки фахверку» was left to lie on a wall purlin.
  const [braceTag, purlinTag] = [
    placeTag('в’язі', [0.62, 0.4, 0.8].map((t) => ({ from: xy([W, s * t, E * t]), leaders: [[64, 0], [82, 0], [100, 0]] as Pt[] })), baysBase.view, bayTaken, bayLines, { bars, others: greyLines, ring: false }),
    // up from a purlin, over the roof where the picture is free (10.10, owner: «"прогони" краще показати зверху де є
    // вільне місце» — the ring had put it under the side wall, among the other names)
    placeTag('прогони', tagPurlins.flatMap((x) => [2.3, 1.9, 1.5, 0.7].filter((t) => t * s < end).map((t) => ({
      from: xy([x, s * t, roofZ(x)]),
      leaders: [[0, -44], [-16, -44], [0, -60]] as Pt[],
    }))), baysBase.view, bayTaken, bayLines, { bars, others: greyLines, ring: false }),
  ];
  const postTag =
    // on a post, into the end wall beside it, or above the roof from its top
    placeTag('стійки фахверку', [
      ...[...postXs].reverse().flatMap((x) => [0.8, 0.62, 0.45].map((t) => ({ from: xy([x, 0, E * t]), leaders: [[-24, -14], [24, -14], [-24, 14], [24, 14]] as Pt[] }))),
      ...postXs.map((x) => ({ from: xy([x, 0, roofZ(x) - 0.3]), leaders: [[-18, -34], [18, -34], [-30, -50]] as Pt[] })),
      // or down from a post's foot, under the end wall
      ...postXs.map((x) => ({ from: xy([x, 0, E * 0.12]), leaders: [[-24, 58], [24, 58], [-36, 74], [36, 74]] as Pt[] })),
    ], baysBase.view, bayTaken, bayLines, { bars, others: greyLines });
  const wallPurlinTag =
    // on a wall purlin of the end wall, the name above or below it; else out from the side wall's
    placeTag('стінові прогони', [
      ...bands.map(({ z, from, to }) => ({ from: xy([(from + to) / 2, 0, z]), leaders: [[-14, -20], [14, -20], [-14, 22], [14, 22]] as Pt[] })),
      ...sideWall.flatMap((t) => [(2 * E) / 3, E / 3].map((z) => ({ from: xy([W, s * t, z]), leaders: [[26, -16], [30, 10], [26, 16]] as Pt[] }))),
    ], baysBase.view, bayTaken, bayLines, { bars, others: greyLines });
  const baysTags = [braceTag, purlinTag, wallPurlinTag, postTag];
  const baysCamera = camera(baysFocus, 1.5, union([baysEssentials, ...baysTags.map((tag) => tag.box)]));

  // The overview as the configurator shows it (07.10): the frame, its footings and the letters of its dimensions held
  // together and centred — the picture's own fit leaves room on the right for the bays' bubbles, which the configurator
  // does not draw, and the hangar sat off to the left
  const overviewBox = union([
    pointsBox([[0, 0, 0], [W, 0, 0], [0, end, 0], [W, end, 0], [0, 0, E], [W / 2, 0, R], [W / 2, end, R], [W, end, E], [0, end, E],
      [0, 0, DIM_Z], [W, 0, DIM_Z], [W + DIM_A, 0, 0], [W + DIM_A, s, 0]]),
    ...footings.map((footing) => footing.box), [hx - 6, hty, hx + 6, hy],
    labelBoxes.L, labelBoxes.H, labelBoxes.a,
  ]);
  const overviewCamera = camera(
    [(overviewBox[0] + overviewBox[2]) / 2, (overviewBox[1] + overviewBox[3]) / 2],
    1.6,
    [overviewBox[0] - 10, overviewBox[1] - 10, overviewBox[2] + 10, overviewBox[3] + 10],
  );

  // The loads' windows (10.10, owner): the hangar itself — its frames, down to the footings — held whole and centred,
  // pushed in as far as that allows. Snow was the whole picture (zoom 1), its dimensions' room round it and the hangar
  // small in it («так далеко можна не віддаляти»); the wind's window was kept inside the picture with the hangar high and
  // off to one side («відцентрувати по центру сцени наш об'єкт»).
  const building = pointsBox([[0, 0, 0], [W, 0, 0], [0, 0, E], [W / 2, 0, R], [W, 0, E], [0, end, E], [W / 2, end, R], [W, end, E], [W, end, 0],
    [-0.75, -0.75, -1.1], [W + 0.75, -0.75, -1.1], [W + 0.75, end, -1.1]]);
  const centred = (box: Box) => camera([(box[0] + box[2]) / 2, (box[1] + box[3]) / 2], 2, box);
  const snowCamera = centred(union([
    building,
    ...[0.72, 1.28].flatMap((t) => [0.17, 0.38, 0.62, 0.83].map((f) => { const [ax, ay] = xy([W * f, t * s, roofZ(W * f)]); return around([ax, ay - 26], 4); })),
    ...columnXs.map((x) => around(down([x, s, -1.1], 6), 18, 6)),
  ]));
  // the wind's: its whole path too, the arrows in front of the end wall, the ground under the footings and the leaning bay
  const windCamera = centred(union([
    building,
    pointsBox([[W * 0.2, -WIND, E * 0.25], [W * 0.8, -WIND, E * 0.25], [0, 0, R], [W / 2, s * (1 + LEAN), R + 0.3], [W, s * (1 + LEAN), E]]),
    ...braceBases.map(([x, d]) => around(down([x, d, -1.1], 6), 18, 6)),
  ]));

  return {
    tags: { frame: frameTags, bays: baysTags },
    nodePoints,
    cameras: {
      span: shot(spanCamera), frame: shot(frameCamera), bays: shot(baysCamera),
      snow: shot(snowCamera), wind: shot(windCamera), overview: shot(overviewCamera),
    },
  };
}
