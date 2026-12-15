import {
  GAP,
  type Plane,
  type Pt,
  SLOPE,
  add,
  heading,
  leftOf,
  line,
  meet,
  profileOf,
  screwSide,
  squareCut,
} from './geometry';
import { Bolts, Part, Profile, Screws, Sheet, callout } from './DrawingParts';

// --- Б · A purlin on a top-chord node: the sloping top chord, the vertical and the diagonal meeting it at the node on a
// gusset, square-cut clear of the chord and of each other, screws in pairs across each member on the gusset and a bolt
// on each web; the purlin, a Z-profile in section, sitting on the chord right over the node, held by a short angle cleat
// on screws on its downhill side. The chord falls to the right, the diagonal falls to the truss's middle on the left.
const layout = {
  node: [176, 104] as Pt,
  chordHalf: 11,
  reach: 166,
  postHalf: 9,
  postEnd: 228,
  /** The diagonal: its angle below the horizontal, to the left; half its width; its length to the break */
  diagonal: 48,
  diagonalHalf: 8,
  diagonalLength: 176,
  /** The gusset: its right edge past the post; how far along the diagonal its square end stands; its bottom edge */
  gussetRight: 22,
  gussetAlong: 78,
  /** The purlin's section: its height, its flanges' width, its lips; the cleat's upstand and leg */
  purlin: [46, 17, 6] as const,
  cleat: [27, 21] as const,
};

export function PurlinDrawing() {
  const fall = heading(SLOPE);
  const up = leftOf(fall);
  const N = layout.node;
  const chord = profileOf({ from: add(N, fall, -layout.reach), to: add(N, fall, layout.reach), half: layout.chordHalf, broken: true });
  const chordUnder: Plane = [add(N, up, -(layout.chordHalf + GAP)), [-up[0], -up[1]]];
  const post = profileOf({ from: N, to: [N[0], layout.postEnd], half: layout.postHalf, lip: 2.4, cuts: [chordUnder] });
  const down = heading(180 - layout.diagonal);
  const clearOf: Plane[] = [chordUnder, [[N[0] - layout.postHalf - GAP, 0], [-1, 0]]];
  const cut = squareCut(N, down, layout.diagonalHalf, clearOf);
  const diagonal = profileOf({ from: add(N, down, cut), to: add(N, down, layout.diagonalLength), half: layout.diagonalHalf, lip: 2.2 });
  // The gusset behind the node: its top edge inside the chord, its left edge along the diagonal, square across it at its
  // end, then level to the right edge past the post
  const outer = leftOf(down);
  const gEnd = add(add(N, down, layout.gussetAlong), outer, -(layout.diagonalHalf + 12));
  const gTurn = add(gEnd, outer, 2 * layout.diagonalHalf + 24);
  const gx = N[0] + layout.postHalf + layout.gussetRight;
  const inChord = (p: Pt, d: Pt) => meet(p, d, add(N, up, layout.chordHalf - 3), fall);
  const gusset = `${line(inChord(gEnd, down), gEnd, gTurn, [gx - 7, gTurn[1]], [gx, gTurn[1] - 7], inChord([gx, 0], [0, 1]))}Z`;
  // The purlin and its cleat, square to the chord: x along it (downhill), y up from its top face, over the node
  const seat = add(N, up, layout.chordHalf);
  const local = ([x, y]: Pt): Pt => add(add(seat, fall, x), up, y);
  const [height, flange, lipLength] = layout.purlin;
  const [upstand, leg] = layout.cleat;
  const zed = line(...([[-flange, lipLength + 1.2], [-flange, 1.2], [0, 1.2], [0, height], [flange, height], [flange, height - lipLength]] as const).map(local));
  const cleat = line(...([[2.3, upstand], [2.3, 2.6], [leg, 2.6]] as const).map(local));
  const cleatScrews = [10, 20].map((y) => screwSide(local([7.5, y]), [-fall[0], -fall[1]], 11)).join('')
    + [10, 17].map((x) => screwSide(local([x, 7]), [-up[0], -up[1]], 11)).join('');
  // Fasteners on the gusset: pairs across the chord either side of the webs, across each web, a bolt on each web
  const screws = [
    ...[-36, -28, 18, 26].flatMap((t) => [chord.at(layout.reach + t, 4.2), chord.at(layout.reach + t, -4.2)]),
    ...[16, 23].flatMap((s) => [post.at(s + 14, 3.6), post.at(s + 14, -3.6)]),
    ...[6, 13].flatMap((s) => [diagonal.at(s, 3.2), diagonal.at(s, -3.2)]),
  ];
  const bolts = [post.at(52, 0), diagonal.at(26, 0)];
  // The way: down through the purlin to the node, then down the post and down the diagonal
  const top = local([0, height - 4]);
  const flow: Pt[][] = [[top, N, [N[0], layout.postEnd - 8]], [top, N, add(N, down, layout.diagonalLength - 10)]];
  return (
    <Sheet
      parts={7}
      flow={flow}
      names={[
        callout('Прогін', [226, 30], 'start', local([flange - 5, height])),
        callout('Кріплення прогону', [230, 66], 'start', local([leg - 4, 2.6])),
        callout('Верхній пояс ферми', [128, 44], 'end', chord.at(layout.reach - 70, layout.chordHalf - 1.4)),
        callout(['Фасонка,', 'саморізи й болти'], [224, 166], 'start', [gx - 4, gTurn[1] - 12], post.at(30, 3.6)),
        callout(['Стійка й розкіс', 'з С-профілю'], [224, 208], 'start', post.at(100, -layout.postHalf + 2.4)),
      ]}
    >
      {/* The gusset behind the node, there first */}
      <Part n={1} name="Фасонка" label={[212, 172]}>
        <path className="hv2-detail-plate" d={gusset} />
      </Part>
      {/* The top chord, broken off both ways — along its own line */}
      <Part n={0} dx={-28} dy={-5} ey={-26} name="Верхній пояс" label={[300, 98, 'middle']}>
        <Profile shape={chord} />
      </Part>
      {/* The vertical, up from below, and the diagonal, up along its own line */}
      <Part n={2} dy={46} ey={30} name="Стійка" label={[198, 215]}>
        <Profile shape={post} />
      </Part>
      <Part n={3} dx={-30} dy={34} ex={-22} ey={22} name="Розкіс" label={[44, 226, 'end']}>
        <Profile shape={diagonal} />
      </Part>
      {/* The cleat slid along the chord from downhill; the purlin let down onto the chord against it */}
      <Part n={4} dx={26} dy={5} ey={-46} name="Кріплення прогону" label={[207, 82]}>
        <path className="hv2-detail-cut hv2-detail-key" d={cleat} />
      </Part>
      <Part n={5} dy={-46} ey={-72} name="Прогін" label={[211, 70]}>
        <path className="hv2-detail-cut hv2-detail-strong" d={zed} />
      </Part>
      {/* Screws and bolts, last */}
      <Part n={6}>
        <path className="hv2-detail-key hv2-detail-fix" d={cleatScrews} />
        <Screws at={screws} />
        <Bolts at={bolts} />
      </Part>
    </Sheet>
  );
}
