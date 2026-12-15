import {
  GAP,
  type Plane,
  type Pt,
  SLOPE,
  add,
  breakLine,
  heading,
  leftOf,
  line,
  meet,
  profileOf,
  rect,
  squareCut,
} from './geometry';
import { Bolts, ConcreteHatch, MasonryHatch, Part, Profile, Screws, Sheet, callout } from './DrawingParts';

// --- А · The truss's end on the wall: the wall in section, the belt on it, the support plate on its anchors with an
// upstand welded on, and the truss's heel seated on the plate — its end post, the bottom chord coming in at the post's
// foot, the top chord rising from its head, the first diagonal down from the head towards the middle (broken off before
// it reaches the bottom chord) — all on one heel gusset, on screws and bolts, the post's foot bolted to the upstand.
// Outside is on the left; the truss rises to the right.
const layout = {
  wall: [92, 168] as const,
  belt: [154, 188] as const,
  wallBreak: 230,
  /** A block course's joint across the wall */
  courses: [212] as const,
  plate: [98, 162, 148, 154] as const,
  anchors: [106, 154] as const,
  /** The upstand welded on the plate: its sides and top */
  upstand: [119, 141, 126] as const,
  /** The end post's axis and half its width; the bottom chord's axis; how far the top chord's axis stands above it at the post */
  post: 130,
  postHalf: 8,
  bottom: 114,
  depth: 60,
  chordHalf: 9,
  /** The first diagonal: its axis falls to the next panel point's foot, this far along the bottom chord; its half-width;
   *  how far along it the break stands */
  panel: 96,
  diagonalHalf: 7,
  diagonalReach: 68,
  /** The heel gusset's right edge */
  gussetRight: 174,
  /** Where the chords are broken off */
  topEnd: 306,
  bottomEnd: 344,
};

export function BearingDrawing() {
  const [w0, w1] = layout.wall;
  const [b0, b1] = layout.belt;
  const [p0, p1, pTop, pBottom] = layout.plate;
  const [u0, u1, uTop] = layout.upstand;
  const rise = heading(-SLOPE);
  const up = leftOf(rise);
  const head: Pt = [layout.post, layout.bottom - layout.depth];
  const [s0, s1] = [layout.post - layout.postHalf, layout.post + layout.postHalf];
  const bars: readonly Pt[] = [[w0 + 7, b0 + 7.5], [w1 - 7, b0 + 7.5], [w0 + 7, b1 - 7.5], [w1 - 7, b1 - 7.5]];
  // Anchors: cast in the belt with a head at the foot, up through the plate, a washer and a nut on it
  const anchors = layout.anchors.map((x) => `M${x} ${pBottom}V178M${x - 3.5} 178H${x + 3.5}`).join('');
  const nuts = layout.anchors.map((x) => rect(x - 5.5, pTop - 2, x + 5.5, pTop) + rect(x - 3.6, pTop - 8, x + 3.6, pTop - 2) + `M${x} ${pTop - 11.5}V${pTop - 8}`).join('');
  // The members: the top chord from the post's outer face up the slope; the post from the plate to under the chord; the
  // bottom chord from the post's inner face; the diagonal from the post's head, square-cut clear of post and chord
  const chordUnder: Plane = [add(head, up, -(layout.chordHalf + GAP)), [-up[0], -up[1]]];
  const top = profileOf({ from: add(head, rise, -layout.postHalf / rise[0] - 2), to: add(head, rise, (layout.topEnd - layout.post) / rise[0]), half: layout.chordHalf, cuts: [[[s0, 0], [1, 0]]] });
  const post = profileOf({ from: [layout.post, pTop], to: head, half: layout.postHalf, lip: 2.2, cuts: [chordUnder] });
  const bottom = profileOf({ from: [s1 + GAP, layout.bottom], to: [layout.bottomEnd, layout.bottom], half: layout.chordHalf });
  const foot: Pt = [layout.post + layout.panel, layout.bottom];
  const length = Math.hypot(foot[0] - head[0], foot[1] - head[1]);
  const down: Pt = [(foot[0] - head[0]) / length, (foot[1] - head[1]) / length];
  const cut = squareCut(head, down, layout.diagonalHalf, [chordUnder, [[s1 + GAP, 0], [1, 0]]]);
  const diagonal = profileOf({ from: add(head, down, cut), to: add(head, down, layout.diagonalReach), half: layout.diagonalHalf, lip: 2.2 });
  // The heel gusset: from behind the post to its right edge, from inside the top chord to the bottom chord's lower face,
  // its lower right corner cut back
  const gx = layout.gussetRight;
  const inTop = (x: number): Pt => add(meet(head, rise, [x, 0], [0, 1]), up, layout.chordHalf - 3);
  const gy = layout.bottom + layout.chordHalf;
  const gusset = `${line(inTop(layout.post), inTop(gx), [gx, gy - 7], [gx - 7, gy], [layout.post, gy])}Z`;
  // Fasteners: pairs across each member on the gusset, a bolt on the diagonal, two through the post's foot and the upstand
  const screws = [
    ...[16, 24].flatMap((y) => [[layout.post - 3.4, head[1] + y] as Pt, [layout.post + 3.4, head[1] + y] as Pt]),
    ...[48, 56].flatMap((y) => [[layout.post - 3.4, head[1] + y] as Pt, [layout.post + 3.4, head[1] + y] as Pt]),
    ...[8, 16, 24].flatMap((x) => [bottom.at(x, 3.8), bottom.at(x, -3.8)]),
    ...[16, 24, 32].flatMap((x) => [top.at(x + 8, 3.8), top.at(x + 8, -3.8)]),
    ...[3, 10].flatMap((s) => [diagonal.at(s, 2.8), diagonal.at(s, -2.8)]),
  ];
  const bolts = [diagonal.at(21, 0), [layout.post, uTop + 7] as Pt, [layout.post, pTop - 8] as Pt];
  const flow: Pt[][] = [[add(head, rise, (layout.topEnd - 16 - layout.post) / rise[0]), head, [layout.post, b1 + 4], [layout.post, layout.wallBreak - 6]]];
  return (
    <Sheet
      parts={7}
      flow={flow}
      names={[
        callout('Ферма з С-профілів', [114, 92], 'end', [s0 + 2.2, 88]),
        callout(['Фасонка,', 'саморізи й болти'], [200, 70], 'start', [gx - 5, 76], diagonal.at(21, -3.4)),
        callout('Опорна пластина й анкери', [184, 148], 'start', [p1 - 3, pTop + 3]),
        callout('Армопояс', [184, 176], 'start', [w1 - 3, 172]),
        callout('Газобетонна стіна', [184, 212], 'start', [w1 - 4, 208]),
      ]}
    >
      <defs>
        <MasonryHatch id="hv2-detail-bearing-masonry" />
        <ConcreteHatch id="hv2-detail-bearing-concrete" />
        {/* the belt's hatch stops short of the anchors and the bars */}
        <mask id="hv2-detail-bearing-clear" maskUnits="userSpaceOnUse" x="0" y="0" width="360" height="240">
          <rect width="360" height="240" fill="#fff" />
          <path d={anchors} fill="none" stroke="#000" strokeWidth="5" />
          {bars.map(([cx, cy]) => <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r="3.8" fill="#000" />)}
        </mask>
      </defs>
      {/* The wall in section, its block courses faint across it, broken off below — up from below */}
      <Part n={0} dy={30} ey={20} name="Газобетонна стіна" label={[182, 214]}>
        <rect x={w0} y={b1} width={w1 - w0} height={layout.wallBreak - b1} fill="url(#hv2-detail-bearing-masonry)" />
        <path className="hv2-detail-course" d={layout.courses.map((y) => line([w0, y], [w1, y])).join('')} />
        <path className="hv2-detail-thin" d={line([w0, b1], [w0, layout.wallBreak]) + line([w1, b1], [w1, layout.wallBreak])} />
        <path className="hv2-detail-thin" d={breakLine([(w0 + w1) / 2, layout.wallBreak], [0, 1], (w1 - w0) / 2 + 6)} />
      </Part>
      {/* The monolithic reinforced belt: concrete, its bars, its edge in copper, the anchors cast in it — down onto the wall */}
      <Part n={1} dy={-18} ey={4} name="Армопояс з анкерами" label={[176, 175]}>
        <rect x={w0} y={b0} width={w1 - w0} height={b1 - b0} fill="url(#hv2-detail-bearing-concrete)" mask="url(#hv2-detail-bearing-clear)" />
        {bars.map(([cx, cy]) => <circle key={`${cx}-${cy}`} className="hv2-detail-thin" cx={cx} cy={cy} r="2" />)}
        <path className="hv2-detail-key" d={rect(w0, b0, w1, b1)} />
        <path className="hv2-detail-key" d={anchors} />
      </Part>
      {/* The support plate with its upstand, down onto the anchors */}
      <Part n={2} dy={-30} ey={-14} name="Опорна пластина" label={[170, 146]}>
        <path className="hv2-detail-plate" d={rect(p0, pTop, p1, pBottom)} />
        <path className="hv2-detail-plate" d={rect(u0, uTop, u1, pTop)} />
      </Part>
      {/* The heel gusset, then the truss's end let down onto it: post, chords, the diagonal */}
      <Part n={3} dy={-44} ey={-60} name="Фасонка" label={[122, 60, 'end']}>
        <path className="hv2-detail-plate" d={gusset} />
      </Part>
      <Part n={4} dy={-64} ey={-60} name="Кінець ферми" label={[300, 164, 'middle']}>
        <Profile shape={post} />
        <Profile shape={bottom} />
        <Profile shape={top} />
        <Profile shape={diagonal} />
      </Part>
      {/* The anchors' nuts, then the screws and bolts */}
      <Part n={5} dy={-14} ey={-44} name="Гайки" label={[168, 146]}>
        <path className="hv2-detail-key" d={nuts} />
      </Part>
      <Part n={6} ey={-60}>
        <Screws at={screws} />
        <Bolts at={bolts} />
      </Part>
    </Sheet>
  );
}
