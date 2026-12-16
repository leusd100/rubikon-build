import { around, roofMembersAt, union, type P3, type Pt } from '../dimetric';
import { type FrameSheet, svgNumber } from './sheet';

export function frameMembers(sheet: FrameSheet) {
  const {
    W, E, R, s, bays, continues, DEP, end, truss, roofZ, columnXs,
    model, openings, framing, postXs, purlinXs, panelXs, frames, k, xy, line,
  } = sheet;

  // ── the frame ──
  const columnsAt = (d: number, xs: readonly number[] = columnXs) => xs.map((x) => line([x, d, 0], [x, d, E])).join('');
  // the truss with its web, or the portal frame's rafters with their haunches (dimetric.ts, shared with the general view's
  // frame where a surface is not clad, 10.10)
  const roofAt = (d: number) => roofMembersAt(d, { W, E, R, truss, panelXs }).map((points) => line(...points)).join('');
  const rearFrames = frames.slice(1).map((d) => ({ columns: columnsAt(d), roof: roofAt(d) }));
  const backFrames = rearFrames.map(({ columns, roof }) => columns + roof).join('');
  // …the same, columns and roofs apart: the first view raises the columns before it lays the trusses on them (10.10)
  const backColumns = rearFrames.map(({ columns }) => columns).join('');
  const backRoofs = rearFrames.map(({ roof }) => roof).join('');
  // Past the last bay drawn a long line fades out (owner 02.11: the drawn zigzag breaks read as a doodle): each its own
  // straight path, so its gradient runs along it (frame-tour.css .ft-tail)
  const tail = (x: number, z: number) => (continues ? [line([x, DEP, z], [x, end, z])] : []);
  const edges: P3[] = [[0, 0, E], [W, 0, E], [W / 2, 0, R], [W, 0, 0], [0, 0, 0]];
  const longitudinals = edges.map(([x, , z]) => line([x, 0, z], [x, DEP, z])).join('');
  // the far end wall, when all the building's bays are drawn
  const farEnd = continues ? '' : line([0, DEP, 0], [W, DEP, 0]);

  // Purlins on the roof; wall purlins on the near side wall and on the end wall, between its posts and stopping at its
  // openings; the openings themselves outlined, as the configurator draws them (04.10)
  const purlins = purlinXs.map((x) => line([x, 0, roofZ(x)], [x, DEP, roofZ(x)])).join('');
  const sideGirts = [E / 3, (2 * E) / 3];
  const girts = [
    ...sideGirts.map((z) => line([W, 0, z], [W, DEP, z])),
    ...framing.girts.map(({ z, from, to }) => line([from, 0, z], [to, 0, z])),
  ].join('');
  const openingOutlines = openings.map(({ xM, widthM, heightM }) => line([xM, 0, 0], [xM, 0, heightM], [xM + widthM, 0, heightM], [xM + widthM, 0, 0])).join('');
  const posts = postXs.map((x) => line([x, 0, 0], [x, 0, roofZ(x)])).join('');
  // Bracing in the braced bays the drawing shows — the model's first, last and (from six bays) middle one, so a short
  // building drawn whole is braced as the configurator braces it (04.10): a cross in each long wall (the far one in the
  // back line's ink) and, on both roof slopes, a horizontal wind truss — a cross in every panel between the purlins, from
  // the eave to the ridge (03.10). The loads follow the first bay's.
  const wallCross = (x: number, d = 0) => `${line([x, d, 0], [x, d + s, E])}${line([x, d + s, 0], [x, d, E])}`;
  const wallBracing = wallCross(W);
  const farBracing = wallCross(0);
  const panelEdges = [[0, ...purlinXs.filter((x) => x < W / 2), W / 2], [W / 2, ...purlinXs.filter((x) => x > W / 2), W]];
  // each panel from the ridge side towards its eave, so the wind's drops run out to both long walls
  const panels = panelEdges.flatMap((xs, slope) => xs.slice(1).map((x, index): Pt => (slope === 0 ? [x, xs[index]] : [xs[index], x])));
  const roofCrosses = (d: number) => panels.map(([a, b]) => `${line([a, d, roofZ(a)], [b, d + s, roofZ(b)])}${line([a, d + s, roofZ(a)], [b, d, roofZ(b)])}`).join('');
  const roofBracing = roofCrosses(0);
  const laterBays = [...new Set(model.bracing.map((brace) => brace.bayIndex))].filter((bay) => bay > 0 && bay < bays).map((bay) => bay * s);
  const laterBracing = laterBays.map((d) => `${wallCross(W, d)}${roofCrosses(d)}`).join('');
  const laterFarBracing = laterBays.map((d) => wallCross(0, d)).join('');

  // Footings (10.10, owner: «це буде справді цікавіше»): a pad foundation under every column and post — a pedestal
  // (підколонник) under the base on a wider pad (подушка) — in place of the dashed box that stood for it. Below the
  // ground, so dashed, as hidden edges are; only the pedestal's top, where the column stands, at the ground and solid.
  // A type hint, the same for every hangar: its type and sizes are the designer's, by the soil and the loads, and the
  // note over the drawing says so («умовно»). The visible edges only: the pedestal's top, its three near verticals and
  // its foot on the pad; the pad's top, its three near verticals and its two near lower edges.
  const PEDESTAL_DEPTH = 0.75;
  const FOOTING_DEPTH = 1.1;
  const footingAt = (x: number, d: number, [bx, bd]: Pt = [0.75, 0.75], [px, pd]: Pt = [0.3, 0.3]) => {
    const [t, h] = [PEDESTAL_DEPTH, FOOTING_DEPTH];
    return {
      top: line([x - px, d - pd, 0], [x + px, d - pd, 0], [x + px, d + pd, 0], [x - px, d + pd, 0], [x - px, d - pd, 0]),
      d: [
        line([x - px, d - pd, 0], [x - px, d - pd, -t]), line([x + px, d - pd, 0], [x + px, d - pd, -t]), line([x + px, d + pd, 0], [x + px, d + pd, -t]),
        line([x - px, d - pd, -t], [x + px, d - pd, -t], [x + px, d + pd, -t]),
        line([x - bx, d - bd, -t], [x + bx, d - bd, -t], [x + bx, d + bd, -t], [x - bx, d + bd, -t], [x - bx, d - bd, -t]),
        line([x - bx, d - bd, -t], [x - bx, d - bd, -h], [x + bx, d - bd, -h], [x + bx, d + bd, -h], [x + bx, d + bd, -t]),
        line([x + bx, d - bd, -t], [x + bx, d - bd, -h]),
      ].join(''),
      box: union(([[x - px, d - pd, 0], [x + px, d + pd, 0], [x - bx, d - bd, -t], [x + bx, d + bd, -t], [x - bx, d - bd, -h], [x + bx, d + bd, -h], [x + bx, d - bd, -h], [x - bx, d + bd, -h]] as P3[]).map((point) => around(xy(point), 1))),
    };
  };
  // The posts' footings smaller than the columns' — a 1 m pad, a 0.4 m pedestal; one under two posts that stand closer
  // than their footings are wide (the jambs of two gates side by side, 04.10), its pad and pedestal as wide as both
  const postFootings = postXs.reduce<{ from: number; to: number }[]>((groups, x) => {
    const last = groups.at(-1);
    if (last && x - last.to < 1.1) last.to = x;
    else groups.push({ from: x, to: x });
    return groups;
  }, []).map(({ from, to }) => ({ x: (from + to) / 2, pad: [0.5 + (to - from) / 2, 0.5] as Pt, pedestal: [0.2 + (to - from) / 2, 0.2] as Pt }));
  const footings = [
    ...frames.flatMap((d) => columnXs.map((x) => footingAt(x, d))),
    ...postFootings.map(({ x, pad, pedestal }) => footingAt(x, 0, pad, pedestal)),
  ];
  const footingPath = (x: number, d: number, pad?: Pt, pedestal?: Pt) => {
    const footing = footingAt(x, d, pad, pedestal);
    return `${footing.top}${footing.d}`;
  };
  const groundUnder = (points: readonly P3[]) => points.map((point) => {
    const [cx, cy] = xy(point);
    return [9, 16].map((r) => `M${svgNumber(cx - r)},${svgNumber(cy + r * 0.3)}q${r},${svgNumber(r * 0.5)} ${r * 2},0`).join('');
  }).join('');
  // The ground line along the footings' outer top edges — out at 1.4 m it ran through the side footings (03.10) — with
  // a short hatch under it, as a section marks the ground (10.10): strokes at 45° in the line's own vertical plane, the
  // same length and about the same spacing on the sheet along the front and along the side
  const slab = line([-0.75, -0.75, 0], [W + 0.75, -0.75, 0], [W + 0.75, DEP, 0]);
  const tails = {
    back: [...edges.flatMap(([x, , z]) => tail(x, z)), ...tail(W + 0.75, 0)],
    thin: [...purlinXs.flatMap((x) => tail(x, roofZ(x))), ...sideGirts.flatMap((z) => tail(W, z))],
  };
  const hatchLength = 6 / k;
  const hatchAlong = (from: number, to: number, spacing: number, stroke: (at: number) => string) => {
    const count = Math.max(1, Math.floor((to - from) / spacing));
    return Array.from({ length: count }, (_, index) => stroke(from + ((index + 0.5) * (to - from)) / count)).join('');
  };
  const groundHatch = hatchAlong(-0.75, W + 0.75, 11 / k, (x) => line([x, -0.75, 0], [x - hatchLength, -0.75, -hatchLength]))
    + hatchAlong(-0.75, DEP, 22 / k, (d) => line([W + 0.75, d, 0], [W + 0.75, d - hatchLength, -hatchLength]));

  return {
    columnsAt, roofAt, backFrames, backColumns, backRoofs, longitudinals, farEnd, purlins,
    girts, openingOutlines, posts, wallBracing, farBracing, roofBracing, laterBracing, laterFarBracing,
    postFootings, footings, footingPath, groundUnder, slab, tails, groundHatch,
  };
}

export type FrameMembers = ReturnType<typeof frameMembers>;
