export type Pt = readonly [number, number];
export const at2 = (value: number) => Math.round(value * 100) / 100;
export const add = ([x, y]: Pt, [dx, dy]: Pt, k = 1): Pt => [x + dx * k, y + dy * k];
const sub = ([x, y]: Pt, [dx, dy]: Pt): Pt => [x - dx, y - dy];
const dot = ([x, y]: Pt, [dx, dy]: Pt) => x * dx + y * dy;
const lerp = (a: Pt, b: Pt, t: number): Pt => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
/** A unit vector at `degrees` from the drawing's x, turning down (the sheet's y runs down) */
export const heading = (degrees: number): Pt => [Math.cos((degrees * Math.PI) / 180), Math.sin((degrees * Math.PI) / 180)];
/** Square to d, a quarter turn to its left on the sheet */
export const leftOf = ([x, y]: Pt): Pt => [y, -x];
const pair = ([x, y]: Pt) => `${at2(x)} ${at2(y)}`;
export const line = (...points: readonly Pt[]) => `M${points.map(pair).join('L')}`;
export const rect = (x0: number, y0: number, x1: number, y1: number) => `${line([x0, y0], [x1, y0], [x1, y1], [x0, y1])}Z`;
/** Where the line through p along d meets the line through q along e */
export function meet(p: Pt, d: Pt, q: Pt, e: Pt): Pt {
  const t = ((q[0] - p[0]) * e[1] - (q[1] - p[1]) * e[0]) / (d[0] * e[1] - d[1] * e[0]);
  return add(p, d, t);
}
/** A break line across a member: through `at`, across the member's direction `along` (a unit vector), `half` each side,
 *  with the drafting «Z» in its middle */
export function breakLine(at: Pt, along: Pt, half: number) {
  const across: Pt = [-along[1], along[0]];
  const point = (s: number, w: number) => add(add(at, across, s), along, w);
  return line(point(-half, 0), point(-2.6, 0), point(-1, 3.6), point(1, -3.6), point(2.6, 0), point(half, 0));
}

/** A half-plane: a point on its edge and the normal towards the side kept */
export type Plane = readonly [Pt, Pt];
const sideOf = ([p, n]: Plane, q: Pt) => dot(sub(q, p), n);
/** A convex outline kept on the inner side of every plane (Sutherland–Hodgman) */
function clip(points: readonly Pt[], planes: readonly Plane[]) {
  let outline: Pt[] = [...points];
  for (const plane of planes) {
    const kept: Pt[] = [];
    outline.forEach((q, index) => {
      const r = outline[(index + 1) % outline.length];
      const [sq, sr] = [sideOf(plane, q), sideOf(plane, r)];
      if (sq >= 0) kept.push(q);
      if (sq >= 0 !== sr >= 0) kept.push(lerp(q, r, sq / (sq - sr)));
    });
    outline = kept;
  }
  return outline;
}
/** The part of a segment on the inner side of every plane */
function clipSegment(a: Pt, b: Pt, planes: readonly Plane[]): readonly [Pt, Pt] | null {
  let [t0, t1] = [0, 1];
  for (const plane of planes) {
    const [sa, sb] = [sideOf(plane, a), sideOf(plane, b)];
    if (sa < 0 && sb < 0) return null;
    if (sa < 0) t0 = Math.max(t0, sa / (sa - sb));
    else if (sb < 0) t1 = Math.min(t1, sa / (sa - sb));
  }
  return t0 < t1 ? [lerp(a, b, t0), lerp(a, b, t1)] : null;
}

/** A member of thin-walled C-profile in elevation, along its axis from `from` to `to`, `half` its depth each side: its
 *  `from` end cut to fit (by `cuts`, or square), its `to` end — and its `from` end too when `broken` — broken off */
type Member = { from: Pt; to: Pt; half: number; lip?: number; cuts?: readonly Plane[]; broken?: boolean };
export function profileOf({ from, to, half, lip = 2.6, cuts = [], broken = false }: Member) {
  const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
  const along: Pt = [(to[0] - from[0]) / length, (to[1] - from[1]) / length];
  const across = leftOf(along);
  const at = (s: number, r: number) => add(add(from, along, s), across, r);
  // The outline from the far break round the fitted end and back to it: its closing edge is the break's, not drawn
  const outline = clip([at(length, half), at(0, half), at(0, -half), at(length, -half)], cuts);
  const ends: Plane[] = [[from, along], [to, [-along[0], -along[1]]]];
  const edges = broken
    ? [clipSegment(at(0, half), at(length, half), cuts), clipSegment(at(0, -half), at(length, -half), cuts)]
    : [outline];
  const lips = [half - lip, lip - half].map((r) => clipSegment(at(0, r), at(length, r), [...cuts, ...ends]));
  const breakAt = (s: number) => breakLine(at(s, 0), along, half + 5);
  return {
    at,
    fill: `${line(...outline)}Z`,
    edge: edges.filter((points) => points !== null).map((points) => line(...points!)).join(''),
    lips: lips.filter((points) => points !== null).map((points) => line(...points!)).join(''),
    breaks: (broken ? breakAt(0) : '') + breakAt(length),
  };
}

/** How far along a member its square-cut end must stand for both its corners to clear every plane */
export function squareCut(from: Pt, along: Pt, half: number, planes: readonly Plane[]) {
  const across = leftOf(along);
  let s = 0;
  while (s < 200 && [half, -half].some((r) => planes.some((plane) => sideOf(plane, add(add(from, along, s), across, r)) < 0))) s += 0.25;
  return s;
}

/** A screw seen side-on through the plates it joins: its head on the near face, its shank along `into` */
export const screwSide = (head: Pt, into: Pt, length = 8.5) => {
  const across = leftOf(into);
  return line(add(head, across, 2.4), add(head, across, -2.4)) + line(head, add(head, into, length));
};

/** The roof's slope on every drawing that has one: the scheme's own, fitted to the rakes measured on the photo */
export const SLOPE = 10.5;
/** The clear gap a member's cut end keeps from what it stops at */
export const GAP = 3;
