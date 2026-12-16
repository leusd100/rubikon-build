import { crosses, overlaps, within, type Box, type Pt, type Segment } from '../dimetric';
import { TAG, VIEW, svgNumber } from './sheet';

/** A name's width: Manrope 600 runs at most ~0.62 em a letter in these words (measured, 03.10) */
const tagWidth = (label: string) => label.length * TAG * 0.62;

/** The paint around a name, half of it on either side of the letters, at a phone's line weight (--ft-k). Laid out at
 *  the 5 px it was: the 7 px painted since 09.10 (frame-tour.css .ft-tag, audit F73) only parts the members a name
 *  still lies on from its letters — counted here, it moved the names onto more of them (141 → 166 crossings) */
const HALO = (5 * 1.55) / 2;

/** The straight runs of a path the drawing built with `line()` (absolute M…L…) */
export const segmentsOf = (d: string): Segment[] => d.split('M').filter(Boolean).flatMap((run) => {
  const points = run.split('L').map((pair) => pair.split(',').map(Number) as unknown as Pt);
  return points.slice(1).map((point, index): Segment => [points[index], point]);
});

type Tag = { label: string; lines: readonly string[]; d: string; x: number; y: number; anchor: 'start' | 'end'; box: Box };
/** Names a member with a short leader to its label: the first way out (from one of the member's points, at one of the
 *  leaders) that keeps the label inside the window and clear of every label, bubble, footing, dimension line and
 *  leader placed so far — on one line if it can, else in two (a phone's labels are half as large again); failing that,
 *  the first clear one inside the picture, and the camera eases back to take it in. With `bars` — the members the step
 *  lights — of the ways that fit, the one fewest of them run through (09.10, audit F73: «стійки фахверку» sat on the
 *  roof bracing, «стінові прогони» on the wall's cross, copper names on copper lines). Not a hard rule: on the bays'
 *  dense copper grid no way is often clear of all of them. */
/** Whether two segments cross (their ends on either side of each other's line) */
function segmentsCross([[ax, ay], [bx, by]]: Segment, [[cx, cy], [dx, dy]]: Segment) {
  const side = (px: number, py: number, qx: number, qy: number, rx: number, ry: number) => Math.sign((qx - px) * (ry - py) - (qy - py) * (rx - px));
  return side(ax, ay, bx, by, cx, cy) * side(ax, ay, bx, by, dx, dy) < 0 && side(cx, cy, dx, dy, ax, ay) * side(cx, cy, dx, dy, bx, by) < 0;
}

/** Further ways out from a member's point, when its own short ones all meet a lit member: 8 directions, 3 reaches */
const RING: readonly Pt[] = [40, 60, 84, 112].flatMap((r) => [[1, -1], [-1, -1], [1, 0], [-1, 0], [1, 1], [-1, 1], [0.5, -1], [-0.5, -1]]
  .map(([dx, dy]) => [Math.round(r * dx / Math.hypot(dx, dy)), Math.round(r * dy / Math.hypot(dx, dy))] as Pt));

/** What a name keeps off on a step that lights members: those members (`bars`), the drawing's other lines (`others`),
 *  and whether it may go further out on a ring of longer leaders (`ring`) */
type TagAvoid = { bars?: readonly Segment[]; others?: readonly Segment[]; ring?: boolean };
export function placeTag(label: string, ways: readonly { from: Pt; leaders: readonly Pt[] }[], view: Box, taken: Box[], lines: Segment[], { bars = [], others = [], ring = true }: TagAvoid = {}): Tag {
  const words = label.split(' ');
  const layouts = words.length > 1 ? [[label], [words[0], words.slice(1).join(' ')]] : [[label]];
  // With lit members to keep off (the «Прогони й в’язі» step), a name may go further out on a longer leader (10.10, owner:
  // there «текст налазить», on «Ферма» it only adds to the drawing and stays clear)
  // with `ring` off, only the name's own ways: a name the owner wants in one place (10.10, «прогони» above the roof)
  const reach = (leaders: readonly Pt[]) => (bars.length && ring ? [...leaders, ...RING] : leaders);
  const options = layouts.flatMap((rows) => ways.flatMap(({ from: [x, y], leaders }) => reach(leaders).map(([dx, dy]) => {
    const anchor = dx < 0 ? 'end' as const : 'start' as const;
    const [tx, ty] = [x + dx + (dx < 0 ? -4 : 4), y + dy + 5];
    const width = Math.max(...rows.map(tagWidth));
    // under a name in two lines, its halo too: without it the second line sat on the name below on a phone (a two-line
    // «стійки фахверку» on «стінові прогони» at 24 × 60 × 4, 04.10)
    const box: Box = [
      anchor === 'end' ? tx - width - 3 : tx - 3, ty - TAG * 0.78 - 2,
      anchor === 'end' ? tx + 3 : tx + width + 3, ty + TAG * (0.24 + 1.1 * (rows.length - 1)) + 2 + (rows.length > 1 ? HALO : 0),
    ];
    const leader: Segment = [[x, y], [x + dx, y + dy]];
    // the leader leaves its own member: tested from a few units out
    const length = Math.hypot(dx, dy);
    const out: Segment = [[x + (dx * 5) / length, y + (dy * 5) / length], [x + dx, y + dy]];
    return { label, rows, d: `M${svgNumber(x)},${svgNumber(y)}l${dx},${dy}`, x: tx, y: ty, anchor, box, leader, out };
  })));
  const clear = (option: (typeof options)[number]) => !taken.some((box) => overlaps(box, option.box) || crosses(option.leader, box))
    && !lines.some((segment) => crosses(segment, option.box));
  const picture: Box = [4, 4, VIEW.width - 4, VIEW.height - 4];
  // a name keeps off the lit members; its thin leader may cross one on its way, as a drawing's leaders do
  const crossed = (option: (typeof options)[number]) => bars.filter((bar) => crosses(bar, option.box)).length;
  const single = (option: (typeof options)[number]) => option.rows.length === 1;
  // On a step with lit members: of the places where neither the name nor its leader lies on any of them, the one in the
  // clearest space — in one line rather than two, in the step's window rather than out of it (the camera then takes it
  // in), over the fewest of the drawing's other lines, on a short leader that crosses few lit members; only then the
  // least crossed, as it was
  const greyed = (option: (typeof options)[number]) => others.filter((line) => crosses(line, option.box) || segmentsCross(line, option.out)).length;
  const score = (option: (typeof options)[number]) => (single(option) ? 0 : 1000) + (within(option.box, view) ? 0 : 300)
    + greyed(option) * 12 + bars.filter((bar) => segmentsCross(bar, option.out)).length * 10
    + Math.hypot(option.leader[1][0] - option.leader[0][0], option.leader[1][1] - option.leader[0][1]) * 0.35;
  const untouched = bars.length ? options.filter((option) => within(option.box, picture) && clear(option) && crossed(option) === 0) : [];
  const chosen = untouched.reduce<(typeof options)[number] | undefined>((best, option) => (best && score(best) <= score(option) ? best : option), undefined)
    ?? options.filter((option) => within(option.box, view) && clear(option))
      .reduce<(typeof options)[number] | undefined>((best, option) => (best && crossed(best) <= crossed(option) ? best : option), undefined)
    ?? options.find((option) => within(option.box, picture) && clear(option))
    ?? options.find((option) => within(option.box, picture))
    ?? options[0];
  taken.push(chosen.box);
  lines.push(chosen.leader);
  return { label: chosen.label, lines: chosen.rows, d: chosen.d, x: chosen.x, y: chosen.y, anchor: chosen.anchor, box: chosen.box };
}

/** Prefer ridge-side roof labels while retaining a candidate on narrow frames (owner, 05.11). */
export function roofLabelPurlins(positions: readonly number[], width: number) {
  const right = positions.filter((x) => x > width / 2);
  const ridge = right.filter((x) => x < width * 0.8);
  return ridge.length ? ridge : right;
}
